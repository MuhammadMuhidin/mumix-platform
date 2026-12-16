import {tenantTask,HttpError} from './db.mjs';
import {z,parse} from './input.mjs';
const q={operators:"SELECT id,display_name,username,active,email_verified_at,password_setup_pending FROM accounts WHERE tenant_id=$1 AND role='STAFF' ORDER BY display_name,id",rooms:"SELECT id,name,description,monthly_price,yearly_price,active,public_visible FROM rooms WHERE tenant_id=$1 ORDER BY name,id",occupants:"SELECT id,name,phone FROM occupants WHERE tenant_id=$1 ORDER BY name,id",leases:"SELECT l.id,l.room_id,r.name AS room,l.responsible_id,o.name AS responsible,l.starts_on::text,l.ends_on::text,l.cycle,l.rent,l.deposit_expected FROM leases l JOIN rooms r ON r.tenant_id=l.tenant_id AND r.id=l.room_id JOIN occupants o ON o.tenant_id=l.tenant_id AND o.id=l.responsible_id WHERE l.tenant_id=$1 ORDER BY l.starts_on DESC,l.id",invoices:"SELECT i.id,i.lease_id,i.period,i.due_on::text,i.ends_on::text,i.rent,coalesce((SELECT sum(amount) FROM rent_charges c WHERE c.tenant_id=i.tenant_id AND c.invoice_id=i.id),0) AS charges,coalesce((SELECT sum(amount) FROM rent_payments p WHERE p.tenant_id=i.tenant_id AND p.invoice_id=i.id),0) AS paid FROM rent_invoices i WHERE i.tenant_id=$1 ORDER BY i.due_on DESC,i.id",deposits:"SELECT id,lease_id,direction,amount,note,created_at FROM deposit_entries WHERE tenant_id=$1 ORDER BY created_at DESC,id",complaints:"SELECT id,lease_id,note,created_at FROM room_complaints WHERE tenant_id=$1 ORDER BY created_at DESC,id"};
export async function readModel(raw,input){
 const x=parse(z.strictObject({view:z.string().max(40),page:z.number().int().min(1).max(100000).default(1)}),input);
 if(!Object.hasOwn(q,x.view))throw new HttpError(404,'Tidak tersedia.');
 return tenantTask(raw,{},async(c,a)=>{
  
  if(x.view==='operators'&&a.role!=='OWNER')throw new HttpError(403,'Akses ditolak.');
  const r=await c.query(q[x.view]+' LIMIT 26 OFFSET $2',[a.tenant_id,(x.page-1)*25]);
  return {rows:r.rows.slice(0,25),hasNext:r.rows.length>25,page:x.page,entitled:a.entitled,role:a.role};
 });
}
export async function profile(raw){return tenantTask(raw,{},async(c,a)=>({actor:a,outlet:(await c.query('SELECT id,name,slug,address,contact,timezone,subscription_end FROM outlets WHERE id=$1',[a.tenant_id])).rows[0]}));}
