import {z} from 'zod';
import {HttpError,audit,tx,publicTx,tenantScope} from './db.mjs';
import {tenantWrite} from './tenant.mjs';
import {prepareImage,putImage,imageResponse} from './media.mjs';
import {privateBooking} from './public.mjs';
import {uuid} from '../domain/config.mjs';
const schema=z.object({purpose:z.enum(['logo','cover','service','resource','qris']),target:uuid.nullable()}).refine(x=>['service','resource'].includes(x.purpose)===!!x.target);
export async function uploadAsset(a,req){
 const p=schema.safeParse({purpose:req.headers.get('x-media-purpose'),target:req.headers.get('x-media-target')||null});if(!p.success)throw new HttpError(400,'Tujuan gambar tidak valid');const x=p.data;
 async function check(c,t){if(x.target){const table=x.purpose==='service'?'services':'resources';if(!(await c.query('SELECT 1 FROM '+table+' WHERE tenant_id=$1 AND id=$2',[t.id,x.target])).rowCount)throw new HttpError(404,'Data tidak ditemukan');}}
 await tenantWrite(a,'configure',['owner'],check);const img=await prepareImage(req),object=await putImage(a.tenant_id,img);
 return tenantWrite(a,'configure',['owner'],async(c,t)=>{await check(c,t);if(x.purpose!=='qris')await c.query('UPDATE media_assets SET active=false WHERE tenant_id=$1 AND purpose=$2 AND ($3::uuid IS NULL OR service_id=$3 OR resource_id=$3) AND active',[t.id,x.purpose,x.target]);
 const row=(await c.query('INSERT INTO media_assets(tenant_id,purpose,service_id,resource_id,object_key) VALUES($1,$2,$3,$4,$5) RETURNING id',[t.id,x.purpose,x.purpose==='service'?x.target:null,x.purpose==='resource'?x.target:null,object])).rows[0];await audit(c,t.id,a.id,'asset_uploaded',row.id,{purpose:x.purpose});return row;});
}
export async function publicAsset(slug,id,a=null){
 if(!uuid.safeParse(id).success)throw new HttpError(404,'Gambar tidak ditemukan');
 const q=await (a?tx:publicTx)(async c=>{
 const t=(await c.query("SELECT id FROM tenants WHERE suspension<>'blocked' AND (($1::uuid IS NOT NULL AND id=$1) OR ($1::uuid IS NULL AND slug=$2 AND publication<>'draft'))",[a?.tenant_id??null,slug])).rows[0];
 if(!t)throw new HttpError(404,'Gambar tidak ditemukan');
 await tenantScope(c,t.id);
 return c.query(`SELECT m.object_key FROM media_assets m JOIN tenants t ON t.id=m.tenant_id
 WHERE m.id=$1 AND m.active AND m.purpose<>'qris' AND t.suspension<>'blocked'
 AND (($2::uuid IS NOT NULL AND t.id=$2) OR ($2::uuid IS NULL AND t.slug=$3 AND t.publication<>'draft'))
 AND (m.service_id IS NULL OR EXISTS(SELECT 1 FROM services s WHERE s.tenant_id=t.id AND s.id=m.service_id AND s.active))
 AND (m.resource_id IS NULL OR EXISTS(SELECT 1 FROM resources r WHERE r.tenant_id=t.id AND r.id=m.resource_id AND r.active))`,[id,a?.tenant_id??null,slug]);
 },{readOnly:true,slug});
 if(!q.rowCount)throw new HttpError(404,'Gambar tidak ditemukan');return imageResponse(q.rows[0].object_key);
}
export async function privateQris(raw){const key=await publicTx(async c=>{const {t,b}=await privateBooking(c,raw,{lock:true});const method=b.snapshot.method;if(method?.kind!=='qris')throw new HttpError(404,'QRIS tidak tersedia');const row=(await c.query("SELECT object_key FROM media_assets WHERE tenant_id=$1 AND id=$2 AND purpose='qris'",[t.id,method.details.qrAssetId])).rows[0];if(!row)throw new HttpError(404,'QRIS tidak tersedia');return row.object_key;});return imageResponse(key);}

/** Only owners may preview QRIS linked to their own current payment methods. */
export async function ownerAsset(a,id){
 if(!uuid.safeParse(id).success)throw new HttpError(404,'Gambar tidak ditemukan');
 const key=await tenantWrite(a,'read',['owner'],async(c,t)=>{
  const row=(await c.query(`SELECT m.object_key FROM media_assets m WHERE m.tenant_id=$1 AND m.id=$2 AND m.active
  AND (m.purpose<>'qris' OR EXISTS(SELECT 1 FROM payment_methods p WHERE p.tenant_id=m.tenant_id AND p.kind='qris' AND p.details->>'qrAssetId'=m.id::text))`,[t.id,id])).rows[0];
  if(!row)throw new HttpError(404,'Gambar tidak ditemukan');return row.object_key;
 });
 const response=await imageResponse(key);response.headers.set('Cache-Control','private, no-store');return response;
}
