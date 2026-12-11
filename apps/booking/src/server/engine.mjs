import {policyView} from '../domain/reservation-policy.mjs';
import {randomUUID} from 'node:crypto';
import {sessionImpact,enforceImpact} from './action-guard.mjs';
import {z} from 'zod';
import {tx,tenantLock,HttpError,audit} from './db.mjs';
import {tenantWrite,assertAccess} from './tenant.mjs';
import {uuid,dateTime,name,int} from '../domain/config.mjs';
import {MINUTE,openRange,quote,normalizePhone} from '../domain/availability.mjs';
import {digest} from './auth.mjs';
import {bookingToken} from './booking-token.mjs';
import {calendarDates,exclusiveDateAvailable} from '../domain/date-availability.mjs';
import {localDate,localStart,addDate,moveMonth} from '../domain/public-booking-slots.mjs';
const range=z.object({serviceId:uuid,start:dateTime,end:dateTime,participants:int(1,1000),selected:z.record(z.string(),uuid),sessionId:uuid.nullable()}).strict();
const request=range.extend({customerName:name,phone:z.string().max(40),answers:z.record(z.string(),z.unknown()),methodId:uuid.nullable(),quoteHash:z.string().regex(/^[a-f0-9]{64}$/),consent:z.boolean().optional(),key:z.string().regex(/^[a-zA-Z0-9_-]{32,100}$/)}).strict();
const sessionSchema=z.object({serviceId:uuid,resourceId:uuid,start:dateTime,end:dateTime,capacity:int(1,1000),selected:z.record(z.string(),uuid)}).strict();
function parse(s,v){const x=s.safeParse(v);if(!x.success)throw new HttpError(400,'Data reservasi tidak valid');return x.data;}
function domain(fn){try{return fn();}catch(e){throw new HttpError(400,e.message);}}
export async function expireHolds(c,id){
 const expiredChanges=await c.query("UPDATE reschedules SET state='expired',resolved_at=now() WHERE tenant_id=$1 AND state='pending' AND hold_until<=now() RETURNING id,booking_id",[id]);
 for(const x of expiredChanges.rows){await c.query('UPDATE allocations SET active=false WHERE tenant_id=$1 AND reschedule_id=$2',[id,x.id]);await audit(c,id,null,'reschedule_expired',x.booking_id);}
 const q=await c.query(`UPDATE bookings b SET status='expired',updated_at=now() WHERE tenant_id=$1 AND status IN ('held','approval_pending','correction') AND hold_until<=now()
 AND NOT EXISTS(SELECT 1 FROM ledger l WHERE l.tenant_id=b.tenant_id AND l.booking_id=b.id AND l.kind='receipt')
 AND NOT EXISTS(SELECT 1 FROM payment_proofs p WHERE p.tenant_id=b.tenant_id AND p.booking_id=b.id AND p.status IN ('pending_scan','pending')) RETURNING id,snapshot`,[id]);
 for(const x of q.rows){await c.query('UPDATE allocations SET active=false WHERE tenant_id=$1 AND booking_id=$2',[id,x.id]);if(x.snapshot.flowVersion===2)await c.query("UPDATE cancellation_requests SET state='rejected',resolved_at=now() WHERE tenant_id=$1 AND booking_id=$2 AND state='pending'",[id,x.id]);await audit(c,id,null,'expired',x.id);}
 // Close missed appointments independently of payment review. Never discard the evidence.
 const missed=(await c.query(`UPDATE bookings b SET status='expired',hold_until=NULL,updated_at=now()
 WHERE tenant_id=$1 AND snapshot->>'flowVersion'='2' AND status IN ('held','correction','proof_pending','approval_pending')
 AND starts_at<=now() RETURNING id`,[id])).rows;
 for(const x of missed){
  await c.query('UPDATE allocations SET active=false WHERE tenant_id=$1 AND booking_id=$2',[id,x.id]);
  await c.query("UPDATE cancellation_requests SET state='rejected',resolved_at=now() WHERE tenant_id=$1 AND booking_id=$2 AND state='pending'",[id,x.id]);
  await c.query(`INSERT INTO refund_obligations(tenant_id,booking_id,amount,state,reason)
  SELECT $1,$2,net-due,'due','Reservasi kedaluwarsa' FROM
  (SELECT coalesce(sum(CASE WHEN kind='receipt' THEN amount ELSE -amount END),0) net FROM ledger WHERE tenant_id=$1 AND booking_id=$2) l,
  (SELECT coalesce(sum(amount),0) due FROM refund_obligations WHERE tenant_id=$1 AND booking_id=$2 AND state='due') o WHERE net>due`,[id,x.id]);
  await audit(c,id,null,'expired',x.id,{reason:'Jadwal terlewati'});
 }
}
async function blocked(c,id,rid,start,end){return (await c.query('SELECT 1 FROM blocks WHERE tenant_id=$1 AND (resource_id IS NULL OR resource_id=$2) AND starts_at<$4 AND ends_at>$3 LIMIT 1',[id,rid,new Date(start),new Date(end)])).rowCount>0;}
async function exclusiveFree(c,id,rid,start,end,ignoreBooking=null){
 if(await blocked(c,id,rid,start,end))return false;
 if((await c.query('SELECT 1 FROM allocations WHERE tenant_id=$1 AND resource_id=$2 AND active AND starts_at<$4 AND ends_at>$3 AND ($5::uuid IS NULL OR booking_id<>$5) LIMIT 1',[id,rid,new Date(start),new Date(end),ignoreBooking])).rowCount)return false;
 return !(await c.query('SELECT 1 FROM session_resources sr JOIN service_sessions s ON s.tenant_id=sr.tenant_id AND s.id=sr.session_id WHERE sr.tenant_id=$1 AND sr.resource_id=$2 AND s.active AND sr.starts_at<$4 AND sr.ends_at>$3 LIMIT 1',[id,rid,new Date(start),new Date(end)])).rowCount;
}
async function serviceData(c,t,id){
 const s=(await c.query('SELECT * FROM services WHERE tenant_id=$1 AND id=$2 AND active',[t.id,id])).rows[0];if(!s)throw new HttpError(404,'Layanan tidak ditemukan');
 const resources=(await c.query('SELECT g.group_key,g.selection,r.id,r.name,r.kind,r.capacity FROM service_resources g JOIN resources r ON r.tenant_id=g.tenant_id AND r.id=g.resource_id WHERE g.tenant_id=$1 AND g.service_id=$2 AND r.active ORDER BY r.id',[t.id,id])).rows;
 const count=(await c.query('SELECT count(DISTINCT group_key)::int AS n FROM service_resources WHERE tenant_id=$1 AND service_id=$2',[t.id,id])).rows[0].n;
 const groups=Object.groupBy(resources,x=>x.group_key);if(!count||Object.keys(groups).length!==count)throw new HttpError(409,'Sumber daya tidak tersedia');return {s,resources,groups};
}
function timing(t,s,x,lead=true){
 const start=Date.parse(x.start),end=Date.parse(x.end),from=start-s.buffer_before*MINUTE,to=end+s.buffer_after*MINUTE;
 const price=domain(()=>quote(s,start,end,x.participants,t.timezone));
 if(!openRange(from,to,t.timezone,t.config.schedule))throw new HttpError(409,'Di luar jadwal operasional');
 const now=Date.now();
 if(start<now||lead&&(start<now+t.config.leadMin*MINUTE||start>now+t.config.leadMax*MINUTE))throw new HttpError(409,'Di luar batas pengajuan');
 return {start,end,from,to,...price};
}
async function chooseExclusive(c,t,groups,selected,time,{ignoreBooking=null,sessionCreation=false}={}){
 const result=[];
 for(const key of Object.keys(selected))if(!Object.hasOwn(groups,key))throw new HttpError(400,'Pilihan sumber daya tidak valid');
 for(const [key,choices] of Object.entries(groups)){
 if(choices.some(r=>r.kind==='shared'))continue;
 const selectedId=selected[key],selection=choices[0].selection;
 if(!sessionCreation&&(selection==='manual'&&!selectedId||selection==='auto'&&selectedId))throw new HttpError(400,'Pilihan sumber daya tidak valid');
 const candidates=selectedId?choices.filter(r=>r.id===selectedId):choices;
 let match=null;for(const x of candidates)if(await exclusiveFree(c,t.id,x.id,time.from,time.to,ignoreBooking)){match=x;break;}
 if(!match)throw new HttpError(409,'Jadwal tidak tersedia');result.push({resourceId:match.id,name:match.name,quantity:1,sessionId:null});
 }
 return result;
}
export async function plan(c,t,x,{ignoreBooking=null}={}){
 const {s,resources,groups}=await serviceData(c,t,x.serviceId),time=timing(t,s,x),shared=resources.find(r=>r.kind==='shared');
 let allocations;
 if(shared){
 if(Object.keys(x.selected).length)throw new HttpError(400,'Pilih sesi terjadwal');
 const ss=(await c.query('SELECT * FROM service_sessions WHERE tenant_id=$1 AND id=$2 AND service_id=$3 AND resource_id=$4 AND active',[t.id,x.sessionId,s.id,shared.id])).rows[0];
 if(!ss||+ss.starts_at!==time.start||+ss.ends_at!==time.end||await blocked(c,t.id,shared.id,time.from,time.to))throw new HttpError(409,'Sesi tidak tersedia');
 const used=(await c.query('SELECT coalesce(sum(quantity),0)::int AS n FROM allocations WHERE tenant_id=$1 AND session_id=$2 AND active AND ($3::uuid IS NULL OR booking_id<>$3)',[t.id,ss.id,ignoreBooking])).rows[0].n;
 if(used+x.participants>Math.min(ss.capacity,shared.capacity))throw new HttpError(409,'Kapasitas tidak mencukupi');
 allocations=[{resourceId:shared.id,name:shared.name,quantity:x.participants,sessionId:ss.id}];
 }else{
 if(x.sessionId)throw new HttpError(400,'Sesi tidak valid');
 allocations=await chooseExclusive(c,t,groups,x.selected,time,{ignoreBooking});
 }
 return {s,time,allocations};
}
export async function createSession(a,input){
 const x=parse(sessionSchema,input);return tenantWrite(a,'configure',['owner'],async(c,t)=>{
 await expireHolds(c,t.id);
 const {s,resources,groups}=await serviceData(c,t,x.serviceId),shared=resources.find(r=>r.kind==='shared');
 if(!shared||shared.id!==x.resourceId||x.capacity>shared.capacity)throw new HttpError(400,'Kapasitas sesi tidak valid');
 const time=timing(t,s,{...x,participants:s.min_participants},false);
 if(x.capacity<s.min_participants)throw new HttpError(400,'Kapasitas sesi kurang dari minimal '+s.min_participants+' peserta.');
 if(await blocked(c,t.id,shared.id,time.from,time.to))throw new HttpError(409,'Jadwal sesi atau jeda layanan bertabrakan dengan blokir usaha atau fasilitas. Pilih waktu lain.');
 if((await c.query('SELECT 1 FROM session_resources sr JOIN service_sessions ss ON ss.tenant_id=sr.tenant_id AND ss.id=sr.session_id WHERE sr.tenant_id=$1 AND sr.resource_id=$2 AND ss.active AND sr.starts_at<$4 AND sr.ends_at>$3',[t.id,shared.id,new Date(time.from),new Date(time.to)])).rowCount)throw new HttpError(409,'Jadwal bertabrakan dengan sesi aktif pada fasilitas yang sama. Pilih waktu lain.');
 const picked=await chooseExclusive(c,t,groups,x.selected,time,{sessionCreation:true});
 const ss=(await c.query('INSERT INTO service_sessions(tenant_id,service_id,resource_id,starts_at,ends_at,capacity) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[t.id,s.id,shared.id,x.start,x.end,x.capacity])).rows[0];
 for(const rid of [shared.id,...picked.map(p=>p.resourceId)])await c.query('INSERT INTO session_resources(tenant_id,session_id,resource_id,starts_at,ends_at) VALUES($1,$2,$3,$4,$5)',[t.id,ss.id,rid,new Date(time.from),new Date(time.to)]);
 await audit(c,t.id,a.id,'session_create',ss.id);return ss;
 });
}
export async function deactivateSession(a,id,preview=false){
 parse(uuid,id);return tenantWrite(a,'configure',['owner'],async(c,t)=>{
 await expireHolds(c,t.id);
 const impact=await sessionImpact(c,t,id);if(preview)return impact;enforceImpact(impact);
 if((await c.query('SELECT 1 FROM allocations WHERE tenant_id=$1 AND session_id=$2 AND active',[t.id,id])).rowCount)throw new HttpError(409,'Sesi memiliki reservasi aktif');
 if(!(await c.query('UPDATE service_sessions SET active=false WHERE tenant_id=$1 AND id=$2',[t.id,id])).rowCount)throw new HttpError(404,'Sesi tidak ditemukan');await audit(c,t.id,a.id,'session_deactivate',id);return {ok:true};
 });
}
export async function resolveSlug(c,slug){const t=(await c.query('SELECT id FROM tenants WHERE slug=$1',[slug])).rows[0];if(!t)throw new HttpError(404,'Usaha tidak ditemukan');return t.id;}
function quoteHash(t,p){return digest(JSON.stringify([t.timezone,t.config,p.s.id,p.s.name,p.s.config,p.s.payment_mode,p.s.confirmation,p.s.buffer_before,p.s.buffer_after,p.time.start,p.time.end,p.time.total,p.time.upfront]));}
export async function availability(slug,input,a=null){
 const x=parse(range,input);
 return tx(async c=>{const id=a?.tenant_id??await resolveSlug(c,slug),t=await tenantLock(c,id);assertAccess(t,a?'manual_book':'public_book');await expireHolds(c,id);const p=await plan(c,t,x);return {total:p.time.total,upfront:p.time.upfront,quoteHash:quoteHash(t,p),policy:policyView(p.s.config),confirmation:p.s.confirmation,settleBefore:p.s.config.settleBefore,paymentMode:p.s.payment_mode,autoComplete:p.s.config.autoComplete===true,rules:{holdMinutes:t.config.holdMinutes,earlyMinutes:t.config.earlyMinutes??15,lateMinutes:t.config.lateMinutes??15,leadMin:t.config.leadMin,leadMax:t.config.leadMax},available:true};});
}
// Bounded previews use the same tenant lock, access rules and planner as final booking.
async function previewAccess(slug,a,run){
 if(a)return tenantWrite(a,'manual_book',['owner','staff'],run);
 return tx(async c=>{const t=await tenantLock(c,await resolveSlug(c,slug));assertAccess(t,'public_book');return run(c,t);});
}
export async function manualSlots(a,input){return slotPreview(null,input,a);}
export async function publicSlots(slug,input){return slotPreview(slug,input,null);}
async function slotPreview(slug,input,a){
 const candidates=parse(z.array(range).min(1).max(12),input);
 return previewAccess(slug,a,async(c,t)=>{
  await expireHolds(c,t.id);const results=[];
  for(const x of candidates){
   try{const p=await plan(c,t,x);results.push(a?{available:true,total:p.time.total,upfront:p.time.upfront,quoteHash:quoteHash(t,p),policy:policyView(p.s.config)}:{available:true});}
   catch(e){if(!(e instanceof HttpError)||![400,404,409].includes(e.status))throw e;results.push(a?{available:false,error:e.message}:{available:false});}
  }
  return results;
 });
}
const datePreviewSchema=z.object({serviceId:uuid,month:z.string().regex(/^20[0-9]{2}-(0[1-9]|1[0-2])$/),duration:int(1,1440),participants:int(1,1000),selected:z.record(z.string(),uuid)}).strict();
export async function bookingDates(slug,input,a=null){
 return previewAccess(slug,a,(c,t)=>bookingDatesLocked(c,t,input));
}
// Only trusted server callers can supply the booking being rescheduled.
export async function bookingDatesLocked(c,t,input,{ignoreBooking=null,previous=null}={}){
 const x=parse(datePreviewSchema,input),first=x.month+'-01',next=moveMonth(x.month,1)+'-01',dates=calendarDates(first,addDate(next,-1));
  await expireHolds(c,t.id);const now=Date.now(),tenant={timezone:t.timezone,schedule:t.config.schedule,leadMin:t.config.leadMin,leadMax:t.config.leadMax};
  const result=Object.fromEntries(dates.map(d=>[d,false]));
  if(next<=localDate(now+tenant.leadMin*MINUTE,t.timezone)||first>localDate(now+tenant.leadMax*MINUTE,t.timezone))return result;
  let data;try{data=await serviceData(c,t,x.serviceId);}catch(e){if(e instanceof HttpError&&[404,409].includes(e.status))return result;throw e;}
  const {s,resources,groups}=data,shared=resources.find(r=>r.kind==='shared');
  if(x.participants<s.min_participants||x.participants>s.max_participants)return result;
  if(!shared&&(x.duration<s.duration_min||x.duration>s.duration_max||(x.duration-s.duration_min)%s.duration_step))return result;
  if(shared?Object.keys(x.selected).length:Object.keys(x.selected).some(k=>!Object.hasOwn(groups,k)))return result;
  if(!shared&&Object.entries(groups).some(([k,choices])=>(choices[0].selection==='manual'&&!x.selected[k])||(choices[0].selection==='auto'&&x.selected[k])||(x.selected[k]&&!choices.some(r=>r.id===x.selected[k]))))return result;
  const ids=resources.map(r=>r.id),from=new Date(localStart(addDate(first,-1),'00:00',t.timezone)),to=new Date(localStart(addDate(next,2),'00:00',t.timezone));
  const args=[t.id,ids,from,to];
  const blocks=(await c.query('SELECT resource_id,starts_at,ends_at FROM blocks WHERE tenant_id=$1 AND (resource_id IS NULL OR resource_id=ANY($2::uuid[])) AND starts_at<$4 AND ends_at>$3',args)).rows;
  if(shared){
   const sessions=(await c.query(`SELECT ss.*,coalesce((SELECT sum(a.quantity) FROM allocations a WHERE a.tenant_id=ss.tenant_id AND a.session_id=ss.id AND a.active AND ($6::uuid IS NULL OR a.booking_id<>$6)),0)::int AS used FROM service_sessions ss WHERE ss.tenant_id=$1 AND ss.service_id=$2 AND ss.resource_id=$3 AND ss.active AND ss.starts_at>=$4 AND ss.starts_at<$5`,[t.id,s.id,shared.id,new Date(localStart(first,'00:00',t.timezone)),new Date(localStart(next,'00:00',t.timezone)),ignoreBooking])).rows;
   for(const ss of sessions){
    const d=localDate(+ss.starts_at,t.timezone);if(previous&&+ss.starts_at===+previous.start&&+ss.ends_at===+previous.end)continue;if(result[d]||Number(ss.used)+x.participants>Math.min(ss.capacity,shared.capacity))continue;
    let time;try{time=timing(t,s,{start:ss.starts_at.toISOString(),end:ss.ends_at.toISOString(),participants:x.participants});}catch(e){if(e instanceof HttpError&&[400,409].includes(e.status))continue;throw e;}
    if(!blocks.some(b=>(b.resource_id===null||b.resource_id===shared.id)&&+b.starts_at<time.to&&+b.ends_at>time.from))result[d]=true;
   }
   return result;
  }
  // Fetch all occupied intervals once for this bounded month. No booking identity leaves the server.
  const occupied=(await c.query(`SELECT resource_id,starts_at,ends_at FROM allocations WHERE tenant_id=$1 AND resource_id=ANY($2::uuid[]) AND active AND starts_at<$4 AND ends_at>$3 AND ($5::uuid IS NULL OR booking_id<>$5)
   UNION ALL SELECT sr.resource_id,sr.starts_at,sr.ends_at FROM session_resources sr JOIN service_sessions ss ON ss.tenant_id=sr.tenant_id AND ss.id=sr.session_id WHERE sr.tenant_id=$1 AND sr.resource_id=ANY($2::uuid[]) AND ss.active AND sr.starts_at<$4 AND sr.ends_at>$3`,[...args,ignoreBooking])).rows;
  const busy=new Map(ids.map(id=>[id,[]]));
  for(const b of [...blocks,...occupied]){const interval=[+b.starts_at,+b.ends_at];if(b.resource_id===null){for(const list of busy.values())list.push(interval);}else busy.get(b.resource_id)?.push(interval);}
  for(const d of dates)result[d]=exclusiveDateAvailable(d,tenant,s,groups,busy,x.selected,x.duration,now,previous);
  return result;
}
export async function changeSlotsLocked(c,t,b,input){
 const candidates=parse(z.array(range.omit({serviceId:true,participants:true})).min(1).max(12),input);
 const results=[];for(const x of candidates){
  if(Date.parse(x.start)===+b.starts_at&&Date.parse(x.end)===+b.ends_at){results.push({available:false});continue;}
  try{await plan(c,t,{...x,serviceId:b.service_id,participants:b.participants},{ignoreBooking:b.id});results.push({available:true});}
  catch(e){if(!(e instanceof HttpError)||![400,404,409].includes(e.status))throw e;results.push({available:false});}
 }
 return results;
}
export async function createBooking(slug,input,a=null){
 const x=parse(request,input);
 const run=async(c,t)=>{
 const action=a?'manual_book:'+a.id:'public_book',fingerprint=digest(JSON.stringify(x));
 const prior=(await c.query('SELECT request_hash,result FROM idempotency WHERE tenant_id=$1 AND action=$2 AND key=$3',[t.id,action,x.key])).rows[0];
 if(prior){if(prior.request_hash!==fingerprint)throw new HttpError(409,'Permintaan berbeda');return {...prior.result,token:bookingToken(prior.result.id,'private')};}
 if(x.consent!==true)throw new HttpError(400,'Setujui ketentuan reservasi terlebih dahulu');
 await expireHolds(c,t.id);const planned=await plan(c,t,x),{s,time,allocations}=planned;if(x.quoteHash!==quoteHash(t,planned))throw new HttpError(409,'Harga atau ketentuan berubah. Periksa ulang.');
 const phone=domain(()=>normalizePhone(x.phone)),answers={};
 let method=null;
 if(time.upfront>0){method=(await c.query('SELECT id,kind,label,details FROM payment_methods WHERE tenant_id=$1 AND id=$2 AND active',[t.id,x.methodId])).rows[0];if(!method)throw new HttpError(400,'Pilih metode pembayaran');}
 const id=randomUUID(),raw=bookingToken(id,'private'),checkin=bookingToken(id,'checkin');
 const status=time.upfront>0?'held':s.confirmation==='auto'?'confirmed':'approval_pending';
 const hold=status==='confirmed'?null:new Date(Math.min(Date.now()+t.config.holdMinutes*MINUTE,time.start));
 const snapshot={flowVersion:2,serviceName:s.name,policy:{...s.config,fields:[],cancellationEnabled:s.config.cancellationEnabled!==false,refundEnabled:s.config.refundEnabled??s.config.refundRules.some(r=>r.percent>0)},termsAccepted:x.consent===true,confirmation:s.confirmation,paymentMode:s.payment_mode,method,allocations,timezone:t.timezone,leadMin:t.config.leadMin,leadMax:t.config.leadMax,lateMinutes:t.config.lateMinutes,earlyMinutes:t.config.earlyMinutes??15,verificationMinutes:t.config.verificationMinutes??60,approvalMinutes:t.config.approvalMinutes??60,retryMinutes:t.config.holdMinutes,maxRetries:2,holdMinutes:t.config.holdMinutes,bufferBefore:s.buffer_before,bufferAfter:s.buffer_after};
 await c.query(`INSERT INTO bookings(tenant_id,id,service_id,status,starts_at,ends_at,hold_until,participants,total,upfront,snapshot,customer_name,phone,answers,source,operator_id,private_token_hash,checkin_token_hash)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,[t.id,id,s.id,status,x.start,x.end,hold,x.participants,time.total,time.upfront,JSON.stringify(snapshot),x.customerName,phone,JSON.stringify(answers),a?'manual':'public',a?.id??null,digest(raw),digest(checkin)]);
 for(const p of allocations)await c.query('INSERT INTO allocations(tenant_id,booking_id,resource_id,session_id,starts_at,ends_at,quantity) VALUES($1,$2,$3,$4,$5,$6,$7)',[t.id,id,p.resourceId,p.sessionId,new Date(time.from),new Date(time.to),p.quantity]);
 const result={id,status,total:time.total,upfront:time.upfront,holdUntil:hold?.toISOString()??null};
 await c.query('INSERT INTO idempotency(tenant_id,action,key,request_hash,result) VALUES($1,$2,$3,$4,$5)',[t.id,action,x.key,fingerprint,JSON.stringify(result)]);
 if(!a)await c.query("SELECT enqueue_system_notification('booking.created','tenant',$1,$2)",[t.id,id]);
  await audit(c,t.id,a?.id??null,'booking_created',id);return {...result,token:raw};
 };
 if(a)return tenantWrite(a,'manual_book',['owner','staff'],run);
 return tx(async c=>{const t=await tenantLock(c,await resolveSlug(c,slug));assertAccess(t,'public_book');return run(c,t);});
}
