import {tenantTask,HttpError} from './db.mjs';
import {z,parse} from './input.mjs';
const q={sites:"SELECT latitude AS lat,longitude AS lon,radius_meters FROM attendance_sites WHERE tenant_id=$1",employees:"SELECT account_id,name FROM employees WHERE tenant_id=$1 ORDER BY name,account_id",shifts:"SELECT id,name,start_minute,end_minute,active FROM shifts WHERE tenant_id=$1 ORDER BY name,id",assignments:"SELECT s.id,s.employee_id,e.name AS employee,s.shift_id,s.business_date::text,s.starts_at,s.ends_at,coalesce((SELECT r.proposed_in FROM attendance_corrections r JOIN correction_decisions d ON d.tenant_id=r.tenant_id AND d.request_id=r.id AND d.approved WHERE r.tenant_id=s.tenant_id AND r.assignment_id=s.id ORDER BY d.created_at DESC,d.id DESC LIMIT 1),(SELECT min(occurred_at) FROM attendance_events a WHERE a.tenant_id=s.tenant_id AND a.assignment_id=s.id AND kind='in')) AS check_in,(SELECT min(occurred_at) FROM attendance_events a WHERE a.tenant_id=s.tenant_id AND a.assignment_id=s.id AND kind='out') AS check_out FROM shift_assignments s JOIN employees e ON e.tenant_id=s.tenant_id AND e.account_id=s.employee_id WHERE s.tenant_id=$1 ORDER BY s.starts_at DESC,s.id",absences:"SELECT r.id,r.assignment_id,r.employee_id,r.kind,r.reason,r.created_at,d.approved FROM absence_requests r LEFT JOIN absence_decisions d ON d.tenant_id=r.tenant_id AND d.request_id=r.id WHERE r.tenant_id=$1 ORDER BY r.created_at DESC,r.id",corrections:"SELECT r.id,r.assignment_id,r.employee_id,r.proposed_in,r.proposed_out,r.reason,r.created_at,d.approved FROM attendance_corrections r LEFT JOIN correction_decisions d ON d.tenant_id=r.tenant_id AND d.request_id=r.id WHERE r.tenant_id=$1 ORDER BY r.created_at DESC,r.id"};
export async function readModel(raw,input){
 const x=parse(z.strictObject({view:z.string().max(40),page:z.number().int().min(1).max(100000).default(1)}),input);
 if(!Object.hasOwn(q,x.view))throw new HttpError(404,'Tidak tersedia.');
 return tenantTask(raw,{},async(c,a)=>{
  if(a.role!=='OWNER'&&['sites','employees','shifts'].includes(x.view))throw new HttpError(403,'Akses ditolak.');
  const r=await c.query(q[x.view]+' LIMIT 26 OFFSET $2',[a.tenant_id,(x.page-1)*25]);
  return {rows:r.rows.slice(0,25),hasNext:r.rows.length>25,page:x.page,entitled:a.entitled,role:a.role};
 });
}
export async function profile(raw){return tenantTask(raw,{},async(c,a)=>({actor:a,outlet:(await c.query('SELECT id,name,slug,address,contact,timezone,subscription_end FROM outlets WHERE id=$1',[a.tenant_id])).rows[0]}));}
