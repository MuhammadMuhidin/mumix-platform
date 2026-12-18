import {tenantTask,once,audit,HttpError} from './db.mjs';
import {z,id,name,note,date,parse,one,rule,randomUUID} from './input.mjs';
import {shiftWindow,attendance,verifyLocation,issueQr,verifyQr,recordEvent} from '../domain/attendance.mjs';
function secret(){
 const value=process.env.ATTENDANCE_QR_SECRET;
 if(typeof value!=='string'||! /^[0-9a-f]{64}$/.test(value))throw new Error('ATTENDANCE_QR_SECRET required');
 return Buffer.from(value,'hex');
}
const lat=z.number().min(-90).max(90),lon=z.number().min(-180).max(180);
export async function saveSite(raw,input){
 const x=parse(z.strictObject({key:id,lat,lon,radiusMeters:z.number().int().min(10).max(1000)}),input);
 return tenantTask(raw,{write:true,owner:true},(c,a)=>once(c,a,'site',x.key,x,async()=>{
  await c.query('INSERT INTO attendance_sites(tenant_id,latitude,longitude,radius_meters) VALUES($1,$2,$3,$4) ON CONFLICT(tenant_id) DO UPDATE SET latitude=excluded.latitude,longitude=excluded.longitude,radius_meters=excluded.radius_meters',[a.tenant_id,x.lat,x.lon,x.radiusMeters]);
  await audit(c,a,'site_saved',a.tenant_id);return {id:a.tenant_id};
 }));
}
export async function saveShift(raw,input){
 const x=parse(z.strictObject({key:id,id:id.optional(),name,startMinute:z.number().int().min(0).max(1439),endMinute:z.number().int().min(1).max(2879),active:z.boolean()}),input);
 if(x.endMinute<=x.startMinute||x.endMinute-x.startMinute>1440)throw new HttpError(400,'Durasi shift tidak valid.');
 return tenantTask(raw,{write:true,owner:true},(c,a)=>once(c,a,'shift',x.key,x,async()=>{
  const sid=x.id??randomUUID();
  if(x.id)await one(c,'UPDATE shifts SET name=$3,start_minute=$4,end_minute=$5,active=$6 WHERE tenant_id=$1 AND id=$2 RETURNING id',[a.tenant_id,sid,x.name,x.startMinute,x.endMinute,x.active]);
  else await c.query('INSERT INTO shifts(tenant_id,id,name,start_minute,end_minute,active) VALUES($1,$2,$3,$4,$5,$6)',[a.tenant_id,sid,x.name,x.startMinute,x.endMinute,x.active]);
  await audit(c,a,'shift_saved',sid);return {id:sid};
 }));
}
export async function assignShift(raw,input){
 const x=parse(z.strictObject({key:id,employeeId:id,shiftId:id,date}),input);
 return tenantTask(raw,{write:true,owner:true},(c,a)=>once(c,a,'assignment',x.key,x,async()=>{
  await one(c,"SELECT e.account_id FROM employees e JOIN accounts a ON a.tenant_id=e.tenant_id AND a.id=e.account_id WHERE e.tenant_id=$1 AND e.account_id=$2 AND a.active AND a.role='EMPLOYEE'",[a.tenant_id,x.employeeId]);
  const s=await one(c,'SELECT start_minute,end_minute FROM shifts WHERE tenant_id=$1 AND id=$2 AND active',[a.tenant_id,x.shiftId]);
  const {timezone}=await one(c,'SELECT timezone FROM outlets WHERE id=$1',[a.tenant_id]);
  const w=rule(()=>shiftWindow(x.date,timezone,s.start_minute,s.end_minute));
  if((await c.query("SELECT 1 FROM shift_assignments WHERE tenant_id=$1 AND employee_id=$2 AND starts_at<$4 AND ends_at>$3 LIMIT 1",[a.tenant_id,x.employeeId,new Date(w.start),new Date(w.end)])).rowCount)throw new HttpError(409,'Jadwal kerja bertumpuk.');
  const aid=randomUUID();
  await c.query('INSERT INTO shift_assignments(tenant_id,id,employee_id,shift_id,business_date,starts_at,ends_at) VALUES($1,$2,$3,$4,$5,$6,$7)',[a.tenant_id,aid,x.employeeId,x.shiftId,x.date,new Date(w.start),new Date(w.end)]);
  await audit(c,a,'shift_assigned',aid,{employeeId:x.employeeId});return {id:aid};
 }));
}
export async function qr(raw){
 return tenantTask(raw,{owner:true},async(c,a)=>{
  if(!a.entitled)throw new HttpError(403,'Langganan tidak aktif.');
  await one(c,'SELECT tenant_id FROM attendance_sites WHERE tenant_id=$1',[a.tenant_id]);
  const now=+(await one(c,'SELECT clock_timestamp() AS now',[])).now;
  return {token:issueQr(secret(),a.tenant_id,now),expiresAt:new Date((Math.floor(now/30000)+1)*30000).toISOString()};
 });
}
async function effective(c,a,assignment){
 const raw=(await c.query("SELECT min(occurred_at) FILTER(WHERE kind='in') AS entered,min(occurred_at) FILTER(WHERE kind='out') AS exited FROM attendance_events WHERE tenant_id=$1 AND assignment_id=$2",[a.tenant_id,assignment])).rows[0];
 const correction=(await c.query('SELECT r.proposed_in,r.proposed_out,d.created_at FROM attendance_corrections r JOIN correction_decisions d ON d.tenant_id=r.tenant_id AND d.request_id=r.id WHERE r.tenant_id=$1 AND r.assignment_id=$2 AND d.approved ORDER BY d.created_at DESC,d.id DESC LIMIT 1',[a.tenant_id,assignment])).rows[0];
 return {checkIn:correction?+correction.proposed_in:raw.entered?+raw.entered:null,checkOut:correction?(correction.proposed_out?+correction.proposed_out:raw.exited&&raw.exited>correction.created_at?+raw.exited:null):raw.exited?+raw.exited:null};
}
export async function check(raw,input){
 const x=parse(z.strictObject({key:id,assignmentId:id,event:z.enum(['in','out']),qr:z.string().max(100),fix:z.strictObject({lat,lon,accuracy:z.number().positive().max(1000),capturedAt:z.number().int().nonnegative()})}),input);
 return tenantTask(raw,{write:true,roles:['EMPLOYEE']},(c,a)=>once(c,a,'attendance_event',x.key,x,async()=>{
  const s=await one(c,'SELECT latitude AS lat,longitude AS lon,radius_meters AS "radiusMeters" FROM attendance_sites WHERE tenant_id=$1',[a.tenant_id]);
  const row=await one(c,'SELECT id,starts_at,ends_at FROM shift_assignments WHERE tenant_id=$1 AND id=$2 AND employee_id=$3',[a.tenant_id,x.assignmentId,a.account_id]);
  const now=+(await one(c,'SELECT clock_timestamp() AS now',[])).now;
  if(!verifyQr(secret(),a.tenant_id,x.qr,now)||!verifyLocation(s,x.fix,now))throw new HttpError(403,'QR atau lokasi tidak valid.');
  const window={start:+row.starts_at,end:+row.ends_at},old=await effective(c,a,row.id);
  const absent=(await c.query('SELECT 1 FROM absence_requests r JOIN absence_decisions d ON d.tenant_id=r.tenant_id AND d.request_id=r.id WHERE r.tenant_id=$1 AND r.assignment_id=$2 AND d.approved LIMIT 1',[a.tenant_id,row.id])).rowCount>0;
  rule(()=>recordEvent({window,...old,approvedAbsence:absent},x.event,now));
  const event=await one(c,'INSERT INTO attendance_events(tenant_id,assignment_id,employee_id,kind) VALUES($1,$2,$3,$4) RETURNING id,occurred_at',[a.tenant_id,row.id,a.account_id,x.event]);
  const after=await effective(c,a,row.id);
  const metrics=rule(()=>attendance(window,after.checkIn,after.checkOut));
  // Do not retain the GPS fix or QR in audit details; idempotency retains only a fingerprint.
  await audit(c,a,'attendance_'+x.event,event.id,{assignmentId:row.id});
  return {id:event.id,at:event.occurred_at.toISOString(),...metrics};
 }));
}
export async function requestAbsence(raw,input){
 const x=parse(z.strictObject({key:id,assignmentId:id,kind:z.enum(['permission','sick','leave']),reason:note}),input);
 return tenantTask(raw,{write:true,roles:['EMPLOYEE']},(c,a)=>once(c,a,'absence_request',x.key,x,async()=>{
  const rid=randomUUID();
  await c.query('INSERT INTO absence_requests(tenant_id,id,employee_id,assignment_id,kind,reason) VALUES($1,$2,$3,$4,$5,$6)',[a.tenant_id,rid,a.account_id,x.assignmentId,x.kind,x.reason]);
  await audit(c,a,'absence_requested',rid);return {id:rid};
 }));
}
export async function requestCorrection(raw,input){
 const x=parse(z.strictObject({key:id,assignmentId:id,proposedIn:z.iso.datetime({offset:true}),proposedOut:z.iso.datetime({offset:true}).nullable(),reason:note}),input);
 if(x.proposedOut!==null&&Date.parse(x.proposedOut)<Date.parse(x.proposedIn))throw new HttpError(400,'Waktu tidak valid.');
 return tenantTask(raw,{write:true,roles:['EMPLOYEE']},(c,a)=>once(c,a,'correction_request',x.key,x,async()=>{
  const rid=randomUUID();
  await c.query('INSERT INTO attendance_corrections(tenant_id,id,employee_id,assignment_id,proposed_in,proposed_out,reason) VALUES($1,$2,$3,$4,$5,$6,$7)',[a.tenant_id,rid,a.account_id,x.assignmentId,x.proposedIn,x.proposedOut,x.reason]);
  await audit(c,a,'correction_requested',rid);return {id:rid};
 }));
}
export async function decide(raw,input){
 const x=parse(z.strictObject({key:id,requestId:id,kind:z.enum(['absence','correction']),approved:z.boolean(),note}),input);
 return tenantTask(raw,{write:true,owner:true},(c,a)=>once(c,a,'decision',x.key,x,async()=>{
  const table=x.kind==='absence'?'absence_requests':'attendance_corrections',decisions=x.kind==='absence'?'absence_decisions':'correction_decisions';
  const r=await one(c,'SELECT employee_id FROM '+table+' WHERE tenant_id=$1 AND id=$2',[a.tenant_id,x.requestId]);
  const d=randomUUID();
  await c.query('INSERT INTO '+decisions+'(tenant_id,id,request_id,employee_id,actor_id,approved,note) VALUES($1,$2,$3,$4,$5,$6,$7)',[a.tenant_id,d,x.requestId,r.employee_id,a.account_id,x.approved,x.note]);
  await audit(c,a,x.kind+'_decided',d,{requestId:x.requestId,approved:x.approved});return {id:d,approved:x.approved};
 }));
}
