import {z} from 'zod';
import {tx,db,tenantLock,HttpError,audit} from './db.mjs';
import {randomBytes} from 'node:crypto';
import {hashPassword} from './auth.mjs';
const uuid=z.string().uuid(),name=z.string().trim().min(1).max(150),username=z.string().trim().toLowerCase().regex(/^[a-z0-9._@-]{3,150}$/),money=z.number().int().min(0).max(1000000000000);
const packageData={name,description:z.string().max(3000),price:money,durationDays:z.number().int().min(1).max(3650),regularPrice:money.nullable().optional(),featured:z.boolean().optional()};
const command=z.discriminatedUnion('action',[
 z.object({action:z.literal('create_package'),...packageData}),
 z.object({action:z.literal('update_package'),id:uuid,...packageData,active:z.boolean()}),
 z.object({action:z.literal('create_owner'),name,username}).strict(),
 z.object({action:z.literal('activate'),tenantId:uuid,packageId:uuid,reference:name}),
 z.object({action:z.literal('reset_owner'),tenantId:uuid}).strict(),
 z.object({action:z.literal('suspend'),tenantId:uuid,state:z.enum(['none','limited','blocked']),reason:name})
]);
export async function adminList(){const [p,t,stats]=await Promise.all([
 db().query('SELECT id,name,description,price,duration_days,active,regular_price,featured FROM packages ORDER BY name,id LIMIT 500'),
 db().query(`SELECT t.id,t.name,t.slug,t.publication,t.suspension,t.expires_at,a.username FROM tenants t JOIN accounts a ON a.tenant_id=t.id AND a.role='owner' ORDER BY t.name,t.id LIMIT 500`),
 db().query(`SELECT count(*)::int AS total,count(*) FILTER (WHERE t.suspension='none' AND t.expires_at>now())::int AS active,count(*) FILTER (WHERE t.suspension='none' AND t.expires_at<=now())::int AS expired FROM tenants t JOIN accounts a ON a.tenant_id=t.id AND a.role='owner'`)
]);return {packages:p.rows,tenants:t.rows,tenantSummary:stats.rows[0]};}
export async function adminCommand(actor,input){
 if(actor.role!=='admin'||actor.tenant_id!==null)throw new HttpError(403,'Akses ditolak');
 const parsed=command.safeParse(input);if(!parsed.success)throw new HttpError(400,'Data tidak valid');
 const x=parsed.data;
 const credential=['create_owner','reset_owner'].includes(x.action)?randomBytes(32).toString('hex'):null;
 const hash=credential?await hashPassword(credential):null;
 return tx(async c=>{
 const valid=await c.query("SELECT 1 FROM accounts a JOIN sessions s ON s.account_id=a.id WHERE a.id=$1 AND a.role='admin' AND a.active AND s.token_hash=$2 AND s.expires_at>now() FOR SHARE OF a",[actor.id,actor.sessionHash]);if(!valid.rowCount)throw new HttpError(403,'Akses ditolak');
 if(x.action==='create_package'||x.action==='update_package'){
  // Serialize package edits; omitted fields from old clients preserve existing presentation.
  await c.query('SELECT pg_advisory_xact_lock(78162043)');
  const old=x.action==='update_package'?(await c.query('SELECT regular_price,featured FROM packages WHERE id=$1 FOR UPDATE',[x.id])).rows[0]:null;
  if(x.action==='update_package'&&!old)throw new HttpError(404,'Paket tidak ditemukan');
  const regular=x.regularPrice===undefined?(old?.regular_price??null):x.regularPrice;
  if(regular!==null&&BigInt(regular)<=BigInt(x.price))throw new HttpError(400,'Harga normal harus lebih besar dari harga jual');
  const active=x.action==='create_package'||x.active;
  const featured=active&&(x.featured??old?.featured??false);
  if(featured&&(await c.query('SELECT 1 FROM packages WHERE active AND featured AND ($1::uuid IS NULL OR id<>$1)',[x.action==='update_package'?x.id:null])).rowCount)throw new HttpError(409,'Nonaktifkan paket unggulan sebelumnya terlebih dahulu');
  const args=[x.name,x.description,x.price,x.durationDays,regular,featured];
  const q=x.action==='create_package'?await c.query('INSERT INTO packages(name,description,price,duration_days,regular_price,featured) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',args):await c.query('UPDATE packages SET name=$1,description=$2,price=$3,duration_days=$4,regular_price=$5,featured=$6,active=$7 WHERE id=$8 RETURNING id',[...args,x.active,x.id]);
  if(!q.rowCount)throw new HttpError(404,'Paket tidak ditemukan');
  await audit(c,null,actor.id,x.action,q.rows[0].id);return q.rows[0];
 }
 if(x.action==='create_owner'){
  const tenant=(await c.query('INSERT INTO tenants(name) VALUES($1) RETURNING id',[x.name])).rows[0];
  await c.query("INSERT INTO accounts(tenant_id,role,username,password_hash,must_change_password,temporary_password_expires_at) VALUES($1,'owner',$2,$3,true,now()+interval '24 hours')",[tenant.id,x.username,hash]);
  await audit(c,tenant.id,actor.id,x.action,tenant.id);return {...tenant,credential};
 }
 const t=await tenantLock(c,x.tenantId);
 if(x.action==='activate'){
  const p=(await c.query('SELECT id,name,description,price,duration_days FROM packages WHERE id=$1 AND active FOR SHARE',[x.packageId])).rows[0];if(!p)throw new HttpError(404,'Paket tidak aktif');
  const existing=(await c.query('SELECT id,package_id,end_at FROM subscriptions WHERE tenant_id=$1 AND reference=$2',[t.id,x.reference])).rows[0];
  if(existing){if(existing.package_id!==p.id)throw new HttpError(409,'Referensi pembayaran telah dipakai');return existing;}
  const row=(await c.query(`INSERT INTO subscriptions(tenant_id,package_id,snapshot,start_at,end_at,activated_by,reference)
  SELECT id,$2,$3::jsonb,greatest(coalesce(expires_at,now()),now()),greatest(coalesce(expires_at,now()),now())+($4::integer*interval '1 day'),$5,$6 FROM tenants WHERE id=$1 RETURNING id,end_at`,[t.id,p.id,JSON.stringify(p),p.duration_days,actor.id,x.reference])).rows[0];
  await c.query('UPDATE tenants SET expires_at=$2 WHERE id=$1',[t.id,row.end_at]);await audit(c,t.id,actor.id,x.action,row.id);return row;
 }
 if(x.action==='reset_owner'){
  const a=(await c.query("UPDATE accounts SET password_hash=$2,must_change_password=true,temporary_password_expires_at=now()+interval '24 hours' WHERE tenant_id=$1 AND role='owner' RETURNING id",[t.id,hash])).rows[0];
  if(!a)throw new HttpError(404,'Pemilik tidak ditemukan');
  await c.query('DELETE FROM sessions WHERE account_id=$1',[a.id]);await audit(c,t.id,actor.id,x.action,a.id);return {ok:true,credential};
 }
 await c.query('UPDATE tenants SET suspension=$2,suspended_reason=$3 WHERE id=$1',[t.id,x.state,x.reason]);
 if(x.state==='blocked')await c.query('DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE tenant_id=$1)',[t.id]);
 await audit(c,t.id,actor.id,x.action,t.id,{state:x.state,reason:x.reason});return {ok:true};
 });
}
