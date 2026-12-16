import {tenantTask,once,audit,HttpError} from './db.mjs';
import {z,id,name,note,money,method,parse,one,rule,privateToken,randomUUID} from './input.mjs';
import {digest} from '../shared/platform-security.mjs';
import {quote,assertTransition,payment} from '../domain/laundry.mjs';
const serviceInput=z.strictObject({key:id,id:id.optional(),name,unit:z.enum(['kg','piece']),price:z.number().int().min(0).max(1e12),durationMinutes:z.number().int().min(1).max(43200),active:z.boolean()});
export async function saveService(raw,input){
 const x=parse(serviceInput,input);
 return tenantTask(raw,{write:true,owner:true},(c,a)=>once(c,a,'service',x.key,x,async()=>{
  const sid=x.id??randomUUID();
  if(x.id)await one(c,'UPDATE laundry_services SET name=$3,price=$4,duration_minutes=$5,active=$6 WHERE tenant_id=$1 AND id=$2 AND unit=$7 RETURNING id',[a.tenant_id,sid,x.name,x.price,x.durationMinutes,x.active,x.unit]);
  else await c.query('INSERT INTO laundry_services(tenant_id,id,name,unit,price,duration_minutes,active) VALUES($1,$2,$3,$4,$5,$6,$7)',[a.tenant_id,sid,x.name,x.unit,x.price,x.durationMinutes,x.active]);
  await audit(c,a,'service_saved',sid);return {id:sid};
 }));
}
const orderInput=z.strictObject({key:id,customerId:id,lines:z.array(z.strictObject({serviceId:id,quantity:z.number().int().min(1).max(1e6)})).min(1).max(100),note:z.string().trim().max(500)});
export async function createOrder(raw,input){
 const x=parse(orderInput,input);
 const result=await tenantTask(raw,{write:true},(c,a)=>once(c,a,'create_order',x.key,x,async()=>{
  await one(c,'SELECT id FROM laundry_customers WHERE tenant_id=$1 AND id=$2',[a.tenant_id,x.customerId]);
  const services=(await c.query('SELECT id,name,unit,price,duration_minutes,active FROM laundry_services WHERE tenant_id=$1 AND id=ANY($2::uuid[])',[a.tenant_id,x.lines.map(l=>l.serviceId)])).rows;
  const byId=new Map(services.map(s=>[s.id,s]));
  const now=+(await one(c,'SELECT clock_timestamp() AS now',[])).now;
  const q=rule(()=>quote(x.lines.map(l=>{const s=byId.get(l.serviceId);return {quantity:l.quantity,service:s&&{...s,price:Number(s.price),durationMinutes:s.duration_minutes}};}),now));
  const oid=randomUUID(),hash=digest(privateToken('laundry',oid));
  await c.query('INSERT INTO laundry_orders(tenant_id,id,customer_id,created_by,token_hash,total,received_at,due_at,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[a.tenant_id,oid,x.customerId,a.account_id,hash,q.total,new Date(now),new Date(q.dueAt),x.note]);
  for(const l of q.lines)await c.query('INSERT INTO laundry_lines(tenant_id,order_id,service_id,service_name,unit,quantity,unit_price,duration_minutes,amount) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[a.tenant_id,oid,l.serviceId,byId.get(l.serviceId).name,l.unit,l.quantity,l.unitPrice,l.durationMinutes,l.amount]);
  await audit(c,a,'order_created',oid,{total:q.total});
  return {id:oid,total:q.total,dueAt:new Date(q.dueAt).toISOString()};
 }));
 return {...result,token:privateToken('laundry',result.id)};
}
export async function saveCustomer(raw,input){
 const x=parse(z.strictObject({key:id,id:id.optional(),name,phone:z.string().trim().min(8).max(40)}),input);
 return tenantTask(raw,{write:true},(c,a)=>once(c,a,'customer',x.key,x,async()=>{
  const cid=x.id??randomUUID();
  if(x.id)await one(c,'UPDATE laundry_customers SET name=$3,phone=$4 WHERE tenant_id=$1 AND id=$2 RETURNING id',[a.tenant_id,cid,x.name,x.phone]);
  else await c.query('INSERT INTO laundry_customers(tenant_id,id,name,phone) VALUES($1,$2,$3,$4)',[a.tenant_id,cid,x.name,x.phone]);
  await audit(c,a,'customer_saved',cid);return {id:cid};
 }));
}
async function current(c,a,oid){
 const o=await one(c,'SELECT id,status,total FROM laundry_orders WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[a.tenant_id,oid]);
 const paid=await one(c,'SELECT coalesce(sum(amount),0) AS paid FROM laundry_payments WHERE tenant_id=$1 AND order_id=$2',[a.tenant_id,oid]);
 return {...o,total:Number(o.total),paid:Number(paid.paid)};
}
export async function changeStatus(raw,input){
 const x=parse(z.strictObject({key:id,orderId:id,status:z.enum(['processing','ready','collected'])}),input);
 return tenantTask(raw,{write:true},(c,a)=>once(c,a,'order_status',x.key,x,async()=>{
  const o=await current(c,a,x.orderId);
  rule(()=>assertTransition(o.status,x.status,o.total,o.paid));
  await c.query('UPDATE laundry_orders SET status=$3 WHERE tenant_id=$1 AND id=$2',[a.tenant_id,x.orderId,x.status]);
  await audit(c,a,'order_status_changed',x.orderId,{from:o.status,to:x.status});return {id:x.orderId,status:x.status};
 }));
}
export async function receivePayment(raw,input){
 const x=parse(z.strictObject({key:id,orderId:id,amount:money,method,reference:z.string().trim().max(150)}),input);
 return tenantTask(raw,{write:true},(c,a)=>once(c,a,'payment',x.key,x,async()=>{
  const o=await current(c,a,x.orderId);
  if(o.status==='collected')throw new HttpError(409,'Cucian sudah diambil.');
  const next=rule(()=>payment(o.total,o.paid,x.amount)),pid=randomUUID();
  await c.query('INSERT INTO laundry_payments(tenant_id,id,order_id,actor_id,amount,method,reference) VALUES($1,$2,$3,$4,$5,$6,$7)',[a.tenant_id,pid,x.orderId,a.account_id,x.amount,x.method,x.reference]);
  await audit(c,a,'payment_received',pid,{orderId:x.orderId,amount:x.amount});
  return {id:pid,...next};
 }));
}
export async function recordComplaint(raw,input){
 const x=parse(z.strictObject({key:id,orderId:id,note}),input);
 return tenantTask(raw,{write:true},(c,a)=>once(c,a,'complaint',x.key,x,async()=>{
  const cid=randomUUID();
  await c.query('INSERT INTO laundry_complaints(tenant_id,id,order_id,actor_id,note) VALUES($1,$2,$3,$4,$5)',[a.tenant_id,cid,x.orderId,a.account_id,x.note]);
  await audit(c,a,'complaint_recorded',cid,{orderId:x.orderId});return {id:cid};
 }));
}

export async function privateLink(raw,input){const x=parse(z.strictObject({id}),input);return tenantTask(raw,{},async(c,a)=>{await one(c,'SELECT id FROM laundry_orders WHERE tenant_id=$1 AND id=$2',[a.tenant_id,x.id]);return {id:x.id,token:privateToken('laundry',x.id)};});}
