import {snapshotRules} from '../domain/profile-form.mjs';
import {z} from 'zod';
import {HttpError,audit} from './db.mjs';
import {tenantWrite} from './tenant.mjs';
import {loadBooking,balances} from './payments.mjs';
import {expireHolds} from './engine.mjs';
import {attendanceWindow} from '../domain/lifecycle-clock.mjs';
import {reconcileTenant} from './reconcile.mjs';
import {bookingToken} from './booking-token.mjs';
import {digest} from './auth.mjs';
import {uuid,dateTime} from '../domain/config.mjs';
const parse=(s,v)=>{const x=s.safeParse(v);if(!x.success)throw new HttpError(400,'Data tidak valid');return x.data;};
const filters=z.object({from:dateTime,to:dateTime,search:z.string().max(150).default(''),status:z.string().max(30).default(''),paymentStatus:z.enum(['','free','unpaid','partial','paid','refund_due','proof']).default(''),serviceId:uuid.nullable(),resourceId:uuid.nullable(),page:z.number().int().min(0).max(1000),calendar:z.boolean().optional()}).refine(x=>Date.parse(x.to)>Date.parse(x.from)&&Date.parse(x.to)-Date.parse(x.from)<=32*86400000);
export async function listBookings(a,input){
 const x=parse(filters,input);
 return tenantWrite(a,'read',['owner','staff'],async(c,t)=>{
 await reconcileTenant(c,t);
 const pattern='%'+x.search.replace(/[\\%_]/g,'\\$&')+'%';
 const where=` FROM bookings b LEFT JOIN LATERAL (SELECT coalesce(sum(CASE WHEN l.kind='receipt' THEN l.amount ELSE -l.amount END),0) AS net FROM ledger l WHERE l.tenant_id=b.tenant_id AND l.booking_id=b.id) payment ON true WHERE b.tenant_id=$1 AND b.starts_at<$3 AND b.ends_at>$2
 AND ($4='' OR b.customer_name ILIKE $5 OR b.phone ILIKE $5 OR b.id::text ILIKE $5)
 AND ($6='' OR b.status=$6 OR ($6='waiting' AND b.status IN ('held','proof_pending','approval_pending','correction'))) AND ($7::uuid IS NULL OR b.service_id=$7)
 AND ($8::uuid IS NULL OR EXISTS(SELECT 1 FROM allocations al WHERE al.tenant_id=b.tenant_id AND al.booking_id=b.id AND al.resource_id=$8))
 AND ($9='' OR ($9='free' AND b.total=0) OR ($9='paid' AND b.total>0 AND payment.net>=b.total)
 OR ($9='unpaid' AND b.total>0 AND payment.net<=0 AND b.status NOT IN ('cancelled','expired','rejected','no_show'))
 OR ($9='partial' AND payment.net>0 AND payment.net<b.total AND b.status NOT IN ('cancelled','expired','rejected','no_show'))
 OR ($9='refund_due' AND EXISTS(SELECT 1 FROM refund_obligations o WHERE o.tenant_id=b.tenant_id AND o.booking_id=b.id AND o.state='due'))
 OR ($9='proof' AND EXISTS(SELECT 1 FROM payment_proofs p WHERE p.tenant_id=b.tenant_id AND p.booking_id=b.id AND p.status IN ('pending','pending_scan'))))`;
 const args=[t.id,x.from,x.to,x.search,pattern,x.status,x.serviceId,x.resourceId,x.paymentStatus];
 const q=await c.query(`SELECT b.id,b.status,b.starts_at,b.ends_at,b.customer_name,b.phone,b.participants,b.total,b.upfront,b.snapshot,b.source,
 payment.net::text AS net
 ${where}
 ORDER BY b.starts_at,b.id LIMIT $11 OFFSET $10`,[...args,x.calendar?0:x.page*50,x.calendar?2001:51]);
 const counts=await c.query(`SELECT count(*)::int AS total,count(*) FILTER (WHERE b.status IN ('held','proof_pending','approval_pending','correction'))::int AS pending,count(*) FILTER (WHERE b.status='confirmed')::int AS confirmed,count(*) FILTER (WHERE b.status='checked_in')::int AS running,count(*) FILTER (WHERE b.status='completed')::int AS completed ${where}`,args);
 const tasks=await pendingActions(c,t.id);
 if(x.calendar&&q.rows.length>2000)throw new HttpError(422,'Terlalu banyak reservasi untuk kalender. Perkecil rentang atau gunakan filter.');
 return {tasks,summary:counts.rows[0],timezone:t.timezone,items:q.rows.slice(0,x.calendar?2000:50).map(b=>({id:b.id,status:b.status,start:b.starts_at,end:b.ends_at,name:b.customer_name,phone:b.phone,participants:b.participants,total:Number(b.total),upfront:Number(b.upfront),net:Number(b.net),service:b.snapshot.serviceName,resources:b.snapshot.allocations.map(a=>a.name),source:b.source,lateMinutes:b.snapshot.lateMinutes,earlyMinutes:b.snapshot.earlyMinutes??15})),more:!x.calendar&&q.rows.length>50};
 });
}
export async function operatorDetail(a,id){
 parse(uuid,id);
 return tenantWrite(a,'read',['owner','staff'],async(c,t)=>{
 await reconcileTenant(c,t);
 const b=await loadBooking(c,t,id),bal=await balances(c,t.id,id);
 const p=await c.query('SELECT id,amount,status,reason,created_at FROM payment_proofs WHERE tenant_id=$1 AND booking_id=$2 ORDER BY created_at',[t.id,id]);
 const l=await c.query('SELECT id,amount,kind,method,reference,created_at FROM ledger WHERE tenant_id=$1 AND booking_id=$2 ORDER BY created_at',[t.id,id]);
 const ob=await c.query('SELECT id,amount,state,reason FROM refund_obligations WHERE tenant_id=$1 AND booking_id=$2',[t.id,id]);
 const changes=await c.query('SELECT id,state,starts_at,ends_at,total,hold_until,snapshot FROM reschedules WHERE tenant_id=$1 AND booking_id=$2 ORDER BY starts_at',[t.id,id]);
 const cancellations=await c.query('SELECT id,state,reason,created_at FROM cancellation_requests WHERE tenant_id=$1 AND booking_id=$2 ORDER BY created_at',[t.id,id]);
 return {id,flowVersion:b.snapshot.flowVersion??1,serviceId:b.service_id,participants:b.participants,changes:changes.rows,cancellations:cancellations.rows,status:b.status,customer:b.customer_name,phone:b.phone,answers:b.answers,service:b.snapshot.serviceName,resources:b.snapshot.allocations.map(a=>a.name),timezone:b.snapshot.timezone,start:b.starts_at,end:b.ends_at,total:Number(b.total),upfront:Number(b.upfront),paymentMode:b.snapshot.paymentMode??null,policy:b.snapshot.policy,reservationRules:snapshotRules(b.snapshot),termsAccepted:b.snapshot.termsAccepted??null,confirmation:b.snapshot.confirmation,holdUntil:b.hold_until,updatedAt:b.updated_at,verificationMinutes:b.snapshot.verificationMinutes??60,approvalMinutes:b.snapshot.approvalMinutes??60,lateMinutes:b.snapshot.lateMinutes,earlyMinutes:b.snapshot.earlyMinutes??15,balance:bal,proofs:p.rows,ledger:l.rows,refunds:ob.rows,refundDestination:ob.rows.some(r=>r.state==='due')?b.snapshot.refundDestination??null:null,privateToken:bookingToken(b.id,'private')};
 });
}
const command=z.discriminatedUnion('action',[
 z.object({action:z.literal('confirm'),id:uuid}),
 z.object({action:z.literal('checkin'),id:uuid}),
 z.object({action:z.literal('scan'),code:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}),
 z.object({action:z.literal('complete'),id:uuid,earlyConfirmed:z.boolean().optional()})
]);
export async function attendance(a,input){
 const x=parse(command,input);
 return tenantWrite(a,'settle',['owner','staff'],async(c,t)=>{
 let id=x.id;
 if(x.action==='scan'){id=(await c.query('SELECT id FROM bookings WHERE tenant_id=$1 AND checkin_token_hash=$2',[t.id,digest(x.code)])).rows[0]?.id;if(!id)throw new HttpError(404,'Kode tidak ditemukan');}
 const b=await loadBooking(c,t,id),bal=await balances(c,t.id,id),now=Date.now();let status;
 if(x.action==='confirm'){
 if(b.status==='confirmed')return {id,status:b.status};
 if(b.status!=='approval_pending'||bal.net<Number(b.upfront)||+b.starts_at<=now)throw new HttpError(409,'Reservasi tidak dapat dikonfirmasi');
 status='confirmed';await c.query("UPDATE bookings SET status='confirmed',hold_until=NULL,updated_at=now() WHERE tenant_id=$1 AND id=$2",[t.id,id]);
 }else if(x.action==='scan'||x.action==='checkin'){
 if(b.status==='checked_in'||b.status==='completed')return {id,status:b.status};
 if((await c.query("SELECT 1 FROM reschedules WHERE tenant_id=$1 AND booking_id=$2 AND state='pending' UNION ALL SELECT 1 FROM cancellation_requests WHERE tenant_id=$1 AND booking_id=$2 AND state='pending'",[t.id,id])).rowCount)throw new HttpError(409,'Selesaikan pengajuan perubahan jadwal atau pembatalan terlebih dahulu');
 if(b.status!=='confirmed'||now<attendanceWindow(b.starts_at,b.ends_at,b.snapshot.lateMinutes,b.snapshot.earlyMinutes??15).earlyAt||now>=+b.ends_at)throw new HttpError(409,'Di luar waktu check-in');
 if(b.snapshot.policy.settleBefore==='checkin'&&bal.net<Number(b.total))throw new HttpError(409,'Lunasi pembayaran sebelum check-in');
 status='checked_in';await c.query("UPDATE bookings SET status='checked_in',checked_in_at=now(),attendance_actor_id=$3,updated_at=now() WHERE tenant_id=$1 AND id=$2",[t.id,id,a.id]);
 }else{
 if(b.status==='completed')return {id,status:b.status};
 if(now<+b.ends_at&&x.earlyConfirmed!==true)throw new HttpError(409,'Konfirmasi penyelesaian lebih awal diperlukan');
 if(b.status!=='checked_in'||bal.net<Number(b.total))throw new HttpError(409,'Check-in dan pelunasan wajib diselesaikan');
 status='completed';await c.query("UPDATE bookings SET status='completed',completed_at=now(),updated_at=now() WHERE tenant_id=$1 AND id=$2",[t.id,id]);
 }
 await audit(c,t.id,a.id,x.action,id);return {id,status};
 });
}

async function pendingActions(c,id){
 const q=await c.query(`WITH facts AS (
 SELECT b.id,b.customer_name,b.starts_at,b.ends_at,b.status,b.snapshot,
 EXISTS(SELECT 1 FROM payment_proofs p WHERE p.tenant_id=b.tenant_id AND p.booking_id=b.id AND p.status IN ('pending','pending_scan')) proof,
 EXISTS(SELECT 1 FROM cancellation_requests o WHERE o.tenant_id=b.tenant_id AND o.booking_id=b.id AND o.state='pending') cancel,
 EXISTS(SELECT 1 FROM reschedules o WHERE o.tenant_id=b.tenant_id AND o.booking_id=b.id AND o.state='pending') change
 FROM bookings b WHERE b.tenant_id=$1 AND (b.status IN ('held','proof_pending','approval_pending','correction','confirmed','checked_in') OR EXISTS(SELECT 1 FROM payment_proofs p WHERE p.tenant_id=b.tenant_id AND p.booking_id=b.id AND p.status IN ('pending','pending_scan')))
 ), tasks AS (
 SELECT f.*,v.kind FROM facts f CROSS JOIN LATERAL (VALUES
 ('Konfirmasi reservasi',status IN ('proof_pending','approval_pending') OR (proof AND status IN ('expired','cancelled','rejected'))),
 ('Permintaan perubahan atau pembatalan',cancel OR change OR (status IN ('approval_pending','correction','held') AND starts_at<=now())),
 ('Selesaikan reservasi',status='checked_in' AND ends_at<=now())
 ) v(kind,needed) WHERE v.needed
 ), ranked AS (
 SELECT *,count(*) OVER(PARTITION BY kind)::int n,row_number() OVER(PARTITION BY kind ORDER BY starts_at,id) rn FROM tasks
 ) SELECT id,customer_name,starts_at,kind,n FROM ranked WHERE rn<=50 ORDER BY kind,starts_at,id`,[id]);
 const groups=new Map();
 for(const row of q.rows){const g=groups.get(row.kind)??{kind:row.kind,count:row.n,items:[]};g.items.push({id:row.id,name:row.customer_name,start:row.starts_at});groups.set(row.kind,g);}
 return [...groups.values()];
}
