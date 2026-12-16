import {tenantTask,HttpError} from './db.mjs';
import {z,parse} from './input.mjs';
const q={operators:"SELECT id,display_name,username,active,email_verified_at,password_setup_pending FROM accounts WHERE tenant_id=$1 AND role='STAFF' ORDER BY display_name,id",services:"SELECT id,name,unit,price,duration_minutes,active FROM laundry_services WHERE tenant_id=$1 ORDER BY name,id",customers:"SELECT id,name,phone FROM laundry_customers WHERE tenant_id=$1 ORDER BY name,id",orders:"SELECT o.id,o.customer_id,c.name AS customer,o.status,o.total,o.received_at,o.due_at,o.note,coalesce((SELECT sum(p.amount) FROM laundry_payments p WHERE p.tenant_id=o.tenant_id AND p.order_id=o.id),0) AS paid FROM laundry_orders o JOIN laundry_customers c ON c.tenant_id=o.tenant_id AND c.id=o.customer_id WHERE o.tenant_id=$1 ORDER BY o.received_at DESC,o.id",complaints:"SELECT c.id,c.order_id,c.note,c.created_at FROM laundry_complaints c WHERE c.tenant_id=$1 ORDER BY c.created_at DESC,c.id"};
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

const lookups={"customers":"SELECT id,name AS label FROM laundry_customers WHERE tenant_id=$1 AND name ILIKE $2 ORDER BY name,id","services":"SELECT id,name||' · '||CASE unit WHEN 'kg' THEN 'kg' ELSE 'satuan' END AS label,unit,price FROM laundry_services WHERE tenant_id=$1 AND active AND name ILIKE $2 ORDER BY name,id","orders":"SELECT o.id,c.name||' · '||left(o.id::text,8) AS label FROM laundry_orders o JOIN laundry_customers c ON c.tenant_id=o.tenant_id AND c.id=o.customer_id WHERE o.tenant_id=$1 AND (c.name ILIKE $2 OR o.id::text ILIKE $2) ORDER BY o.received_at DESC,o.id"};
export async function lookup(raw,input){const x=parse(z.strictObject({kind:z.string().max(40),q:z.string().trim().max(100).default(''),page:z.number().int().min(1).max(10000).default(1)}),input);if(!Object.hasOwn(lookups,x.kind))throw new HttpError(404,'Tidak tersedia.');return tenantTask(raw,{},async(c,a)=>{const query='%'+x.q.replace(/[\\%_]/g,s=>'\\'+s)+'%';const r=await c.query(lookups[x.kind]+' LIMIT 26 OFFSET $3',[a.tenant_id,query,(x.page-1)*25]);return {rows:r.rows.slice(0,25),hasNext:r.rows.length>25};});}
