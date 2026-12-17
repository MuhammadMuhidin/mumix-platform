import {tenantTask,once,audit,HttpError} from './db.mjs';
import {z,id,name,note,money,method,date,parse,one,rule,privateToken,randomUUID} from './input.mjs';
import {digest} from '../shared/platform-security.mjs';
import {rentPeriods,periodDate,leaseOccupants,applyPayment,depositBalance} from '../domain/rent.mjs';
const roomInput=z.strictObject({key:id,id:id.optional(),name,description:z.string().max(500),monthlyPrice:money,yearlyPrice:money.nullable(),active:z.boolean(),publicVisible:z.boolean()});
export async function saveRoom(raw,input){
 const x=parse(roomInput,input);
 return tenantTask(raw,{write:true,owner:true},(c,a)=>once(c,a,'room',x.key,x,async()=>{
  const rid=x.id??randomUUID();
  if(x.id)await one(c,'UPDATE rooms SET name=$3,description=$4,monthly_price=$5,yearly_price=$6,active=$7,public_visible=$8 WHERE tenant_id=$1 AND id=$2 RETURNING id',[a.tenant_id,rid,x.name,x.description,x.monthlyPrice,x.yearlyPrice,x.active,x.publicVisible]);
  else await c.query('INSERT INTO rooms(tenant_id,id,name,description,monthly_price,yearly_price,active,public_visible) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[a.tenant_id,rid,x.name,x.description,x.monthlyPrice,x.yearlyPrice,x.active,x.publicVisible]);
  await audit(c,a,'room_saved',rid);return {id:rid};
 }));
}
export async function saveOccupant(raw,input){
 const x=parse(z.strictObject({key:id,id:id.optional(),name,phone:z.string().trim().min(8).max(40)}),input);
 return tenantTask(raw,{write:true},(c,a)=>once(c,a,'occupant',x.key,x,async()=>{
  const oid=x.id??randomUUID();
  if(x.id)await one(c,'UPDATE occupants SET name=$3,phone=$4 WHERE tenant_id=$1 AND id=$2 RETURNING id',[a.tenant_id,oid,x.name,x.phone]);
  else await c.query('INSERT INTO occupants(tenant_id,id,name,phone) VALUES($1,$2,$3,$4)',[a.tenant_id,oid,x.name,x.phone]);
  await audit(c,a,'occupant_saved',oid);return {id:oid};
 }));
}
export async function createLease(raw,input){
 const x=parse(z.strictObject({key:id,roomId:id,occupantIds:z.array(id).min(1).max(100),responsibleId:id,start:date,end:date.nullable(),cycle:z.enum(['monthly','yearly']),deposit:z.number().int().min(0).max(1e12)}),input);
 const people=rule(()=>leaseOccupants(x.occupantIds,x.responsibleId));
 if(x.end!==null&&x.end<=x.start)throw new HttpError(400,'Periode sewa tidak valid.');
 const result=await tenantTask(raw,{write:true},(c,a)=>once(c,a,'lease',x.key,{...x,occupantIds:people.occupantIds},async()=>{
  const r=await one(c,'SELECT monthly_price,yearly_price FROM rooms WHERE tenant_id=$1 AND id=$2 AND active',[a.tenant_id,x.roomId]);
  const rent=Number(x.cycle==='monthly'?r.monthly_price:r.yearly_price);
  if(!Number.isSafeInteger(rent)||rent<=0)throw new HttpError(409,'Tarif sewa belum tersedia.');
  const n=(await c.query('SELECT id FROM occupants WHERE tenant_id=$1 AND id=ANY($2::uuid[])',[a.tenant_id,people.occupantIds])).rowCount;
  if(n!==people.occupantIds.length)throw new HttpError(404,'Penghuni tidak tersedia.');
  const lid=randomUUID();
  await c.query('INSERT INTO leases(tenant_id,id,room_id,responsible_id,starts_on,ends_on,cycle,rent,deposit_expected,token_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[a.tenant_id,lid,x.roomId,people.responsibleId,x.start,x.end,x.cycle,rent,x.deposit,digest(privateToken('kos',lid))]);
  for(const oid of people.occupantIds)await c.query('INSERT INTO lease_occupants(tenant_id,lease_id,occupant_id) VALUES($1,$2,$3)',[a.tenant_id,lid,oid]);
  await audit(c,a,'lease_created',lid,{roomId:x.roomId,cycle:x.cycle});return {id:lid};
 }));
 return {...result,token:privateToken('kos',result.id)};
}
async function lease(c,a,lid){
 const r=await one(c,'SELECT id,starts_on::text AS start,ends_on::text AS end,cycle,rent FROM leases WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[a.tenant_id,lid]);
 return {...r,rent:Number(r.rent)};
}
export async function endLease(raw,input){
 const x=parse(z.strictObject({key:id,leaseId:id,end:date}),input);
 return tenantTask(raw,{write:true},(c,a)=>once(c,a,'end_lease',x.key,x,async()=>{
  const l=await lease(c,a,x.leaseId);
  if(x.end<=l.start)throw new HttpError(400,'Periode sewa tidak valid.');
  if((await c.query('SELECT 1 FROM rent_invoices WHERE tenant_id=$1 AND lease_id=$2 AND (ends_on>$3 OR (review_note IS NOT NULL AND ends_on<>$3)) LIMIT 1',[a.tenant_id,l.id,x.end])).rowCount)throw new HttpError(409,'Tanggal bertentangan dengan tagihan terbit. Untuk sewa lanjutan setelah tagihan akhir, buat sewa baru.');
  await c.query('UPDATE leases SET ends_on=$3 WHERE tenant_id=$1 AND id=$2',[a.tenant_id,l.id,x.end]);
  await audit(c,a,'lease_ended',l.id,{end:x.end});return {id:l.id,end:x.end};
 }));
}
// Manual issuance and issue_due_rent share the lease/period uniqueness constraint.
export async function generateRent(raw,input){
 const x=parse(z.strictObject({key:id,leaseId:id}),input);
 return tenantTask(raw,{write:true},(c,a)=>once(c,a,'generate_rent',x.key,x,async()=>{
  const l=await lease(c,a,x.leaseId);
  const today=(await one(c,'SELECT (clock_timestamp() AT TIME ZONE timezone)::date::text AS today FROM outlets WHERE id=$1',[a.tenant_id])).today;
  // Generate complete periods first; a partial final period is explicitly flagged for review.
  let through=today,reviewRequired=false;
  if(l.end!==null){
   for(let i=0;i<1200;i++){
    const start=rule(()=>periodDate(l.start,l.cycle,i)),end=rule(()=>periodDate(l.start,l.cycle,i+1));
    if(start>today||start>=l.end)break;
    if(end>l.end){reviewRequired=true;through=new Date(Date.parse(start+'T00:00:00Z')-86400000).toISOString().slice(0,10);break;}
   }
  }
  const periods=rule(()=>rentPeriods(l,through));let generated=0;
  for(const p of periods){
   const r=await c.query('INSERT INTO rent_invoices(tenant_id,lease_id,period,due_on,ends_on,rent) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(tenant_id,lease_id,period) DO NOTHING RETURNING id',[a.tenant_id,l.id,p.period,p.dueOn,p.endsOn,p.amount]);
   if(r.rowCount){generated++;await audit(c,a,'rent_generated',r.rows[0].id,{leaseId:l.id,period:p.period});}
  }
  return {id:l.id,generated,reviewRequired};
 }));
}
export async function reviewFinalPeriod(raw,input){
 const x=parse(z.strictObject({key:id,leaseId:id,period:z.number().int().min(0).max(1200),rent:z.number().int().min(0).max(1e12),note}),input);
 return tenantTask(raw,{write:true,owner:true},(c,a)=>once(c,a,'review_final_period',x.key,x,async()=>{
  const l=await lease(c,a,x.leaseId),start=rule(()=>periodDate(l.start,l.cycle,x.period)),end=rule(()=>periodDate(l.start,l.cycle,x.period+1));
  if(!l.end||l.end<=start||l.end>=end||x.rent>l.rent)throw new HttpError(409,'Bukan periode terakhir yang terpotong.');
  const today=(await one(c,'SELECT (clock_timestamp() AT TIME ZONE timezone)::date::text AS today FROM outlets WHERE id=$1',[a.tenant_id])).today;
  if(start>today)throw new HttpError(409,'Periode belum jatuh tempo.');
  const iid=randomUUID();
  await c.query('INSERT INTO rent_invoices(tenant_id,id,lease_id,period,due_on,ends_on,rent,review_note) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[a.tenant_id,iid,l.id,x.period,start,l.end,x.rent,x.note]);
  await audit(c,a,'rent_final_reviewed',iid,{leaseId:l.id,period:x.period});return {id:iid};
 }));
}
export async function addCharge(raw,input){
 const x=parse(z.strictObject({key:id,invoiceId:id,kind:z.enum(['electricity','water','other']),description:note,amount:money}),input);
 return tenantTask(raw,{write:true},(c,a)=>once(c,a,'rent_charge',x.key,x,async()=>{
  const cid=randomUUID();
  await c.query('INSERT INTO rent_charges(tenant_id,id,invoice_id,kind,description,amount) VALUES($1,$2,$3,$4,$5,$6)',[a.tenant_id,cid,x.invoiceId,x.kind,x.description,x.amount]);
  await audit(c,a,'rent_charge_added',cid,{invoiceId:x.invoiceId,amount:x.amount});return {id:cid};
 }));
}
export async function receiveRent(raw,input){
 const x=parse(z.strictObject({key:id,invoiceId:id,amount:money,method}),input);
 return tenantTask(raw,{write:true},(c,a)=>once(c,a,'rent_payment',x.key,x,async()=>{
  const i=await one(c,'SELECT rent FROM rent_invoices WHERE tenant_id=$1 AND id=$2',[a.tenant_id,x.invoiceId]);
  const sums=await one(c,'SELECT (SELECT coalesce(sum(amount),0) FROM rent_charges WHERE tenant_id=$1 AND invoice_id=$2) AS charges,(SELECT coalesce(sum(amount),0) FROM rent_payments WHERE tenant_id=$1 AND invoice_id=$2) AS paid',[a.tenant_id,x.invoiceId]);
  const next=rule(()=>applyPayment(Number(i.rent)+Number(sums.charges),Number(sums.paid),x.amount)),pid=randomUUID();
  await c.query('INSERT INTO rent_payments(tenant_id,id,invoice_id,actor_id,amount,method) VALUES($1,$2,$3,$4,$5,$6)',[a.tenant_id,pid,x.invoiceId,a.account_id,x.amount,x.method]);
  await audit(c,a,'rent_payment_received',pid,{invoiceId:x.invoiceId,amount:x.amount});return {id:pid,...next};
 }));
}
export async function recordDeposit(raw,input){
 const x=parse(z.strictObject({key:id,leaseId:id,direction:z.enum(['received','returned']),amount:money,note}),input);
 return tenantTask(raw,{write:true},(c,a)=>once(c,a,'deposit',x.key,x,async()=>{
  const l=await one(c,'SELECT deposit_expected FROM leases WHERE tenant_id=$1 AND id=$2',[a.tenant_id,x.leaseId]);
  const s=await one(c,"SELECT coalesce(sum(amount) FILTER(WHERE direction='received'),0) AS received,coalesce(sum(amount) FILTER(WHERE direction='returned'),0) AS returned FROM deposit_entries WHERE tenant_id=$1 AND lease_id=$2",[a.tenant_id,x.leaseId]);
  const received=Number(s.received)+(x.direction==='received'?x.amount:0),returned=Number(s.returned)+(x.direction==='returned'?x.amount:0);
  if(received>Number(l.deposit_expected))throw new HttpError(409,'Deposit melebihi ketentuan.');
  const remaining=rule(()=>depositBalance(received,returned)),did=randomUUID();
  await c.query('INSERT INTO deposit_entries(tenant_id,id,lease_id,actor_id,direction,amount,note) VALUES($1,$2,$3,$4,$5,$6,$7)',[a.tenant_id,did,x.leaseId,a.account_id,x.direction,x.amount,x.note]);
  await audit(c,a,'deposit_recorded',did,{leaseId:x.leaseId,direction:x.direction,amount:x.amount});return {id:did,remaining};
 }));
}
export async function recordComplaint(raw,input){
 const x=parse(z.strictObject({key:id,leaseId:id,note}),input);
 return tenantTask(raw,{write:true},(c,a)=>once(c,a,'complaint',x.key,x,async()=>{
  const cid=randomUUID();
  await c.query('INSERT INTO room_complaints(tenant_id,id,lease_id,actor_id,note) VALUES($1,$2,$3,$4,$5)',[a.tenant_id,cid,x.leaseId,a.account_id,x.note]);
  await audit(c,a,'complaint_recorded',cid,{leaseId:x.leaseId});return {id:cid};
 }));
}

export async function privateLink(raw,input){const x=parse(z.strictObject({id}),input);return tenantTask(raw,{},async(c,a)=>{await one(c,'SELECT id FROM leases WHERE tenant_id=$1 AND id=$2',[a.tenant_id,x.id]);return {id:x.id,token:privateToken('kos',x.id)};});}
