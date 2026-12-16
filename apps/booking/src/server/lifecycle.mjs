import {z} from 'zod';
import {tx,HttpError,audit} from './db.mjs';
import {tenantWrite,assertAccess} from './tenant.mjs';
import {privateBooking,publicCatalog} from './public.mjs';
import {loadBooking,balances} from './payments.mjs';
import {plan,expireHolds,bookingDatesLocked,changeSlotsLocked} from './engine.mjs';
import {refundAmount} from '../domain/refund.mjs';
import {cancellationAllowed,refundRulesFor} from '../domain/reservation-policy.mjs';
import {uuid,dateTime,name,money} from '../domain/config.mjs';
import {digest} from './auth.mjs';
import {rescheduleAvailability,rescheduleReasonLabels} from '../domain/private-status.mjs';
const parse=(s,v)=>{const x=s.safeParse(v);if(!x.success)throw new HttpError(400,'Data tidak valid');return x.data;};
const reason=z.string().trim().min(1).max(500);
const key=z.string().regex(/^[A-Za-z0-9_-]{32,100}$/);
const change=z.object({start:dateTime,end:dateTime,selected:z.record(z.string(),uuid),sessionId:uuid.nullable(),key}).strict();
const cancellable=['held','proof_pending','approval_pending','correction','confirmed'];
async function pendingProof(c,t,id){return (await c.query("SELECT 1 FROM payment_proofs WHERE tenant_id=$1 AND booking_id=$2 AND status IN ('pending','pending_scan')",[t,id])).rowCount>0;}
async function addRefund(c,t,b,amount,why){
 if(amount<=0)return;
 const bal=await balances(c,t.id,b.id);
 if(amount>bal.net-bal.refundDue)throw new HttpError(409,'Refund melebihi dana diterima');
 await c.query("INSERT INTO refund_obligations(tenant_id,booking_id,amount,state,reason) VALUES($1,$2,$3,'due',$4)",[t.id,b.id,amount,why]);
}
async function clearChange(c,t,id,state='rejected'){
 const q=await c.query("UPDATE reschedules SET state=$3,resolved_at=now() WHERE tenant_id=$1 AND booking_id=$2 AND state='pending' RETURNING id",[t.id,id,state]);
 for(const x of q.rows)await c.query('UPDATE allocations SET active=false WHERE tenant_id=$1 AND reschedule_id=$2',[t.id,x.id]);
}
export async function endBooking(c,t,b,actor,status,why,business=false,refundAt=Date.now()){
 if(await pendingProof(c,t.id,b.id))throw new HttpError(409,'Verifikasi bukti pembayaran terlebih dahulu');
 const bal=await balances(c,t.id,b.id);
 const rules=status==='no_show'&&Number.isInteger(b.snapshot.policy.noShowRefundPercent)?[{minMinutes:0,percent:b.snapshot.policy.noShowRefundPercent}]:refundRulesFor(b.snapshot.policy);
 const amount=business?bal.net-bal.refundDue:refundAmount(rules,+b.starts_at,refundAt,bal.net,bal.refundDue);
 await clearChange(c,t,b.id);
 await c.query('UPDATE bookings SET status=$3,hold_until=NULL,updated_at=now() WHERE tenant_id=$1 AND id=$2',[t.id,b.id,status]);
 await c.query('UPDATE allocations SET active=false WHERE tenant_id=$1 AND booking_id=$2',[t.id,b.id]);
 await c.query("UPDATE cancellation_requests SET state='approved',resolved_at=now(),operator_id=$3 WHERE tenant_id=$1 AND booking_id=$2 AND state='pending'",[t.id,b.id,actor]);
 await addRefund(c,t,b,amount,why);
 await audit(c,t.id,actor,status,b.id,{reason:why,business,refundAmount:amount});return {id:b.id,status,refundAmount:amount};
}
export async function publicCancel(raw,input){
 const why=parse(reason,input.reason);
 return tx(async c=>{const {t,b}=await privateBooking(c,raw,{lock:true});
 if(b.status==='cancelled')return {id:b.id,status:'cancelled'};
 if(!cancellable.includes(b.status))throw new HttpError(409,'Reservasi tidak dapat dibatalkan');
 // Check the existing request before any direct cancellation or refund path.
 const existing=(await c.query("SELECT id,reason FROM cancellation_requests WHERE tenant_id=$1 AND booking_id=$2 AND state='pending'",[t.id,b.id])).rows[0];
 if(existing)return {id:existing.id,status:'pending',reason:existing.reason};
 if(!cancellationAllowed(b.snapshot.policy))throw new HttpError(409,'Reservasi tidak dapat dibatalkan oleh pengunjung');
 const bal=await balances(c,t.id,b.id);
 if(bal.received===0&&!await pendingProof(c,t.id,b.id))return endBooking(c,t,b,null,'cancelled',why);
 const row=(await c.query("INSERT INTO cancellation_requests(tenant_id,booking_id,reason,state) VALUES($1,$2,$3,'pending') RETURNING id",[t.id,b.id,why])).rows[0];
 await c.query("SELECT enqueue_system_notification('booking.cancellation-requested','tenant',$1,$2)",[t.id,row.id]);await audit(c,t.id,null,'cancellation_requested',b.id,{reason:why});return {id:row.id,status:'pending',reason:why};
 });
}
export async function expireChanges(c,tenantId){
 const q=await c.query("UPDATE reschedules SET state='expired',resolved_at=now() WHERE tenant_id=$1 AND state='pending' AND hold_until<=now() RETURNING id,booking_id",[tenantId]);
 for(const x of q.rows){await c.query('UPDATE allocations SET active=false WHERE tenant_id=$1 AND reschedule_id=$2',[tenantId,x.id]);await audit(c,tenantId,null,'reschedule_expired',x.booking_id);}
}
async function swap(c,t,b,row,actor,receipt=null){
 const snap=row.snapshot;
 await c.query('UPDATE allocations SET active=false WHERE tenant_id=$1 AND booking_id=$2 AND reschedule_id IS NULL',[t.id,b.id]);
 await c.query('UPDATE allocations SET reschedule_id=NULL WHERE tenant_id=$1 AND booking_id=$2 AND reschedule_id=$3 AND active',[t.id,b.id,row.id]);
 await c.query('UPDATE bookings SET starts_at=$3,ends_at=$4,total=$5,upfront=$6,snapshot=$7,updated_at=now() WHERE tenant_id=$1 AND id=$2',[t.id,b.id,row.starts_at,row.ends_at,row.total,snap.upfront,JSON.stringify({...b.snapshot,allocations:snap.allocations})]);
 await c.query("UPDATE reschedules SET state='approved',resolved_at=now(),operator_id=$3,receipt_id=$4 WHERE tenant_id=$1 AND id=$2",[t.id,row.id,actor,receipt]);
 const bal=await balances(c,t.id,b.id);
 // A lower price returns at most the overpayment, using the original refund policy.
 const over=Math.max(0,bal.net-Number(row.total));
 const allowed=refundAmount(refundRulesFor(b.snapshot.policy),+b.starts_at,Date.now(),bal.net,bal.refundDue);
 if(Number(row.total)<Number(b.total))await addRefund(c,t,b,Math.min(over,allowed),'Selisih perubahan jadwal');
 await audit(c,t.id,actor,'reschedule_approved',b.id,{previousStart:b.starts_at,previousEnd:b.ends_at,previousTotal:b.total,rescheduleId:row.id});
 return {id:row.id,status:'approved'};
}
async function assertChangeEligible(c,t,b,now=Date.now()){
 const changes=(await c.query("SELECT state FROM reschedules WHERE tenant_id=$1 AND booking_id=$2 AND state IN ('approved','pending')",[t.id,b.id])).rows;
 const cancellations=(await c.query("SELECT state FROM cancellation_requests WHERE tenant_id=$1 AND booking_id=$2 AND state='pending'",[t.id,b.id])).rows;
 const state=rescheduleAvailability({status:b.status,start:b.starts_at,policy:b.snapshot.policy,changes,cancellations},now);
 if(!state.available)throw new HttpError(409,rescheduleReasonLabels[state.reason]??'Perubahan jadwal tidak tersedia');
 return state;
}
async function requestChange(c,t,b,x,actor){
 assertAccess(t,'reschedule');await expireChanges(c,t.id);
 const fp=digest(JSON.stringify(x)),old=(await c.query("SELECT request_hash,result FROM idempotency WHERE tenant_id=$1 AND action=$2 AND key=$3",[t.id,'reschedule:'+b.id,x.key])).rows[0];if(old){if(old.request_hash!==fp)throw new HttpError(409,'Permintaan berbeda');return old.result;}
 const policy=b.snapshot.policy.reschedule,now=Date.now();
 await assertChangeEligible(c,t,b,now);
 if(Date.parse(x.start)===+b.starts_at&&Date.parse(x.end)===+b.ends_at)throw new HttpError(409,'Pilih jadwal yang berbeda');
 await expireHolds(c,t.id);
 const p=await plan(c,t,{...x,serviceId:b.service_id,participants:b.participants},{ignoreBooking:b.id});
 const extra=b.snapshot.flowVersion===2&&b.snapshot.paymentMode!=='prepaid'?0:Math.max(0,p.time.total-Number(b.total)),hold=new Date(Math.min(now+b.snapshot.holdMinutes*60000,+b.starts_at,p.time.start));
 if(+hold<=now)throw new HttpError(409,'Jadwal tidak tersedia');
 const snap={allocations:p.allocations,upfront:b.snapshot.flowVersion===2&&b.snapshot.paymentMode!=='prepaid'?Math.min(Number(b.upfront),p.time.total):p.time.upfront,extra,previousStart:b.starts_at,previousEnd:b.ends_at,previousTotal:Number(b.total)};
 const row=(await c.query("INSERT INTO reschedules(tenant_id,booking_id,starts_at,ends_at,total,hold_until,state,snapshot) VALUES($1,$2,$3,$4,$5,$6,'pending',$7) RETURNING *",[t.id,b.id,x.start,x.end,p.time.total,hold,JSON.stringify(snap)])).rows[0];
 for(const p2 of p.allocations)await c.query('INSERT INTO allocations(tenant_id,booking_id,resource_id,session_id,reschedule_id,starts_at,ends_at,quantity) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[t.id,b.id,p2.resourceId,p2.sessionId,row.id,new Date(p.time.from),new Date(p.time.to),p2.quantity]);
 const result=policy.confirmation==='auto'&&extra===0?await swap(c,t,b,row,actor):{id:row.id,status:'pending',extra,holdUntil:hold.toISOString()};
 await c.query('INSERT INTO idempotency(tenant_id,action,key,request_hash,result) VALUES($1,$2,$3,$4,$5)',[t.id,'reschedule:'+b.id,x.key,fp,JSON.stringify(result)]);
 if(!actor&&result.status==='pending')await c.query("SELECT enqueue_system_notification('booking.reschedule-requested','tenant',$1,$2)",[t.id,row.id]);
 await audit(c,t.id,actor,'reschedule_requested',b.id,{rescheduleId:row.id});return result;
}
function assertPublicChange(b){if(b.snapshot.policy.operatorOnlyReschedule===true)throw new HttpError(403,'Hubungi pengelola untuk mengubah jadwal.');}
export async function publicChange(raw,input){const x=parse(change,input);return tx(async c=>{const {t,b}=await privateBooking(c,raw,{lock:true});assertPublicChange(b);return requestChange(c,t,b,x,null);});}
async function changePreviewLocked(c,t,b,action,input){
 assertAccess(t,'reschedule');await expireChanges(c,t.id);await assertChangeEligible(c,t,b);
 if(action==='slots')return changeSlotsLocked(c,t,b,input);
 if(action!=='dates')throw new HttpError(400,'Aksi tidak didukung');
 const x=parse(z.object({month:z.string(),duration:z.number().int(),selected:z.record(z.string(),uuid)}).strict(),input);
 return bookingDatesLocked(c,t,{...x,serviceId:b.service_id,participants:b.participants},{ignoreBooking:b.id,previous:{start:b.starts_at,end:b.ends_at}});
}
export async function changePreview(raw,action,input){return tx(async c=>{const {t,b}=await privateBooking(c,raw,{lock:true});assertPublicChange(b);return changePreviewLocked(c,t,b,action,input);});}
export async function operatorChangePreview(a,id,action,input){
 parse(uuid,id);
 return tenantWrite(a,'reschedule',['owner','staff'],async(c,t)=>changePreviewLocked(c,t,await loadBooking(c,t,id),action,input));
}
export async function changeOptions(raw){return tx(async c=>{const {t,b}=await privateBooking(c,raw,{lock:true});assertPublicChange(b);assertAccess(t,'reschedule');await expireChanges(c,t.id);await assertChangeEligible(c,t,b);const cat=await publicCatalog(null,{tenant_id:t.id},c);const service=cat.services.find(s=>s.id===b.service_id);if(!service)throw new HttpError(409,'Layanan tidak tersedia untuk perubahan jadwal');return {tenant:cat.tenant,service,participants:b.participants,current:{start:b.starts_at,end:b.ends_at}};});}

const operator=z.discriminatedUnion('action',[
 z.object({action:z.literal('cancel'),bookingId:uuid,reason,business:z.boolean()}),
 z.object({action:z.literal('reject'),bookingId:uuid,reason}),
 z.object({action:z.literal('reconcile_unfulfilled'),bookingId:uuid,reason}),
 z.object({action:z.literal('approve_cancel'),bookingId:uuid,cancellationId:uuid}),
 z.object({action:z.literal('reject_cancel'),bookingId:uuid,cancellationId:uuid,reason}),
 z.object({action:z.literal('no_show'),bookingId:uuid,reason}),
 z.object({action:z.literal('reschedule'),bookingId:uuid,data:change}),
 z.object({action:z.literal('reject_change'),bookingId:uuid,rescheduleId:uuid,reason}),
 z.object({action:z.literal('approve_change'),bookingId:uuid,rescheduleId:uuid,amount:money,method:z.enum(['cash','bank','qris']),reference:name.optional()})
]);
export async function lifecycleCommand(a,input){
 const x=parse(operator,input);
 return tenantWrite(a,'settle',['owner','staff'],async(c,t)=>{
 await expireChanges(c,t.id);const b=await loadBooking(c,t,x.bookingId);
 if(x.action==='reconcile_unfulfilled'){
 if(b.status==='cancelled')return {id:b.id,status:b.status};
 if(!['held','correction','proof_pending','approval_pending'].includes(b.status)||(+b.starts_at>Date.now()&&(!b.hold_until||+b.hold_until>Date.now())))throw new HttpError(409,'Rekonsiliasi hanya tersedia setelah tenggat atau jadwal terlewati');
 return endBooking(c,t,b,a.id,'cancelled',x.reason,true);
 }
 if(x.action==='approve_cancel'||x.action==='reject_cancel'){
 if(!cancellable.includes(b.status))throw new HttpError(409,'Reservasi tidak dapat diproses');
 const request=(await c.query("SELECT id,reason,created_at FROM cancellation_requests WHERE tenant_id=$1 AND booking_id=$2 AND id=$3 AND state='pending' FOR UPDATE",[t.id,b.id,x.cancellationId])).rows[0];
 if(!request)throw new HttpError(409,'Pengajuan pembatalan sudah diproses atau tidak ditemukan');
 if(x.action==='approve_cancel')return endBooking(c,t,b,a.id,'cancelled',request.reason,false,+request.created_at);
 await c.query("UPDATE cancellation_requests SET state='rejected',resolved_at=now(),operator_id=$4 WHERE tenant_id=$1 AND booking_id=$2 AND id=$3",[t.id,b.id,request.id,a.id]);
 await audit(c,t.id,a.id,x.action,b.id,{reason:x.reason,cancellationId:request.id});return {ok:true};
 }
 if(x.action==='cancel'||x.action==='reject'){
 if(!cancellable.includes(b.status)||x.action==='reject'&&b.status!=='approval_pending')throw new HttpError(409,'Reservasi tidak dapat dibatalkan');
 if(x.action==='cancel'&&!x.business&&!cancellationAllowed(b.snapshot.policy))throw new HttpError(409,'Pembatalan oleh pengunjung tidak diizinkan');
 if(x.action==='cancel'&&(await c.query("SELECT 1 FROM cancellation_requests WHERE tenant_id=$1 AND booking_id=$2 AND state='pending'",[t.id,b.id])).rowCount)throw new HttpError(409,'Selesaikan pengajuan pembatalan yang sedang menunggu persetujuan');
 return endBooking(c,t,b,a.id,x.action==='reject'?'rejected':'cancelled',x.reason,x.action==='reject'||x.business);
 }
 if(x.action==='no_show'){
 if((await c.query("SELECT 1 FROM cancellation_requests WHERE tenant_id=$1 AND booking_id=$2 AND state='pending'",[t.id,b.id])).rowCount)throw new HttpError(409,'Selesaikan pengajuan pembatalan terlebih dahulu');
 if(b.status==='no_show')return {id:b.id,status:b.status};
 if(b.status!=='confirmed'||Date.now()<Math.min(+b.ends_at,+b.starts_at+b.snapshot.lateMinutes*60000))throw new HttpError(409,'Belum dapat menandai tidak hadir');
 return endBooking(c,t,b,a.id,'no_show',x.reason);
 }
 if(x.action==='reschedule')return requestChange(c,t,b,x.data,a.id);
 assertAccess(t,'reschedule');
 const row=(await c.query('SELECT * FROM reschedules WHERE tenant_id=$1 AND booking_id=$2 AND id=$3 FOR UPDATE',[t.id,b.id,x.rescheduleId])).rows[0];
 if(!row)throw new HttpError(404,'Pengajuan tidak ditemukan');
 if(x.action==='approve_change'&&row.state==='approved')return {id:row.id,status:'approved'};
 if(row.state!=='pending'||+row.hold_until<=Date.now()||b.status!=='confirmed')throw new HttpError(409,'Pengajuan tidak aktif');
 if(x.action==='reject_change'){await clearChange(c,t,b.id);await audit(c,t.id,a.id,x.action,b.id,{reason:x.reason});return {ok:true};}
 if((await c.query("SELECT 1 FROM cancellation_requests WHERE tenant_id=$1 AND booking_id=$2 AND state='pending'",[t.id,b.id])).rowCount)throw new HttpError(409,'Selesaikan pengajuan pembatalan terlebih dahulu');
 if(x.amount!==row.snapshot.extra)throw new HttpError(409,'Verifikasi selisih pembayaran sesuai nominal');
 const bal=await balances(c,t.id,b.id);
 if(bal.net+x.amount>Number(row.total)&&Number(row.total)>=Number(b.total))throw new HttpError(409,'Kelebihan pembayaran');
 let receipt=null;if(x.amount>0){receipt=(await c.query("INSERT INTO ledger(tenant_id,booking_id,kind,amount,method,reference,operator_id) VALUES($1,$2,'receipt',$3,$4,$5,$6) RETURNING id",[t.id,b.id,x.amount,x.method,'BOOKING-CHANGE-'+row.id,a.id])).rows[0].id;}
 return swap(c,t,b,row,a.id,receipt);
 });
}
