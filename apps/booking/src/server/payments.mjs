import {z} from 'zod';
import {tenantQuery,tx,HttpError,audit} from './db.mjs';
import {privateBooking} from './public.mjs';
import {tenantWrite} from './tenant.mjs';
import {expireHolds} from './engine.mjs';
import {uuid,name,money} from '../domain/config.mjs';
import {initialPaymentDue} from '../domain/private-status.mjs';
import {digest} from './auth.mjs';
import {prepareImage,putImage,imageResponse} from './media.mjs';
const positive=money.min(1),key=z.string().regex(/^[A-Za-z0-9_-]{32,100}$/);
const parse=(s,v)=>{const x=s.safeParse(v);if(!x.success)throw new HttpError(400,'Data pembayaran tidak valid');return x.data;};
export async function balances(c,t,id){
 const q=(await c.query("SELECT coalesce(sum(amount) FILTER(WHERE kind='receipt'),0)::text AS received,coalesce(sum(amount) FILTER(WHERE kind='refund'),0)::text AS refunded FROM ledger WHERE tenant_id=$1 AND booking_id=$2",[t,id])).rows[0];
 const due=(await c.query("SELECT coalesce(sum(amount),0)::text AS due FROM refund_obligations WHERE tenant_id=$1 AND booking_id=$2 AND state='due'",[t,id])).rows[0];
 return {received:Number(q.received),refunded:Number(q.refunded),refundDue:Number(due.due),net:Number(q.received)-Number(q.refunded)};
}
export async function loadBooking(c,t,id){
 parse(uuid,id);await expireHolds(c,t.id);const b=(await c.query('SELECT * FROM bookings WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[t.id,id])).rows[0];if(!b)throw new HttpError(404,'Reservasi tidak ditemukan');return b;
}
function proofAllowed(b){return ['held','correction'].includes(b.status)&&b.hold_until&&+b.hold_until>Date.now()&&+b.starts_at>Date.now();}
async function checkProof(c,t,b,amount,uploadKey,sha=null){
 const existing=(await c.query('SELECT id,amount,content_sha FROM payment_proofs WHERE tenant_id=$1 AND booking_id=$2 AND upload_key=$3',[t.id,b.id,uploadKey])).rows[0];
 if(existing){if(Number(existing.amount)!==amount||sha&&existing.content_sha!==sha)throw new HttpError(409,'Permintaan berbeda');return existing;}
 if(!proofAllowed(b))throw new HttpError(409,'Pengiriman bukti tidak tersedia');
 const bal=await balances(c,t.id,b.id);
 if(amount!==initialPaymentDue(b.upfront,bal.net)||amount<=0)throw new HttpError(409,'Nominal pembayaran berubah. Periksa kembali tagihan dan transfer sesuai nominal yang tertera.');
 const counts=(await c.query("SELECT count(*)::int AS n,count(*) FILTER(WHERE status IN ('pending','pending_scan'))::int AS pending FROM payment_proofs WHERE tenant_id=$1 AND booking_id=$2",[t.id,b.id])).rows[0];
 if(counts.pending||counts.n>=1+b.snapshot.maxRetries)throw new HttpError(409,'Batas pengiriman bukti tercapai');return null;
}
export async function uploadProof(raw,req){
 const amount=parse(positive,Number(req.headers.get('x-payment-amount'))),uploadKey=parse(key,req.headers.get('x-request-key'));
 const initial=await tx(async c=>{const {t,b}=await privateBooking(c,raw,{lock:true});const prior=await checkProof(c,t,b,amount,uploadKey);return {tenant:t.id,prior};});
 const prepared=await prepareImage(req);
 // Do not hold a database lock during untrusted upload or object IO.
 if(initial.prior){if(initial.prior.content_sha!==prepared.sha)throw new HttpError(409,'Permintaan berbeda');return {id:initial.prior.id};}const objectKey=await putImage(initial.tenant,prepared);
 return tx(async c=>{const {t,b}=await privateBooking(c,raw,{lock:true});const prior=await checkProof(c,t,b,amount,uploadKey,prepared.sha);if(prior)return {id:prior.id};
 const p=(await c.query("INSERT INTO payment_proofs(tenant_id,booking_id,object_key,amount,status,content_sha,upload_key) VALUES($1,$2,$3,$4,'pending',$5,$6) RETURNING id",[t.id,b.id,objectKey,amount,prepared.sha,uploadKey])).rows[0];
 await c.query("UPDATE bookings SET status='proof_pending',hold_until=NULL,updated_at=now() WHERE tenant_id=$1 AND id=$2",[t.id,b.id]);await c.query("SELECT enqueue_system_notification('booking.proof-ready','tenant',$1,$2)",[t.id,p.id]);await audit(c,t.id,null,'proof_submitted',b.id);return p;
 });
}
export async function uploadEvidence(a,id,req){
 parse(uuid,id);await tenantWrite(a,'settle',['owner','staff'],async(c,t)=>{await loadBooking(c,t,id);});
 const img=await prepareImage(req),uploadKey=digest(id+':'+img.sha),action='operator_evidence';
 const prior=await tenantWrite(a,'settle',['owner','staff'],async(c,t)=>{await loadBooking(c,t,id);return (await c.query('SELECT result FROM idempotency WHERE tenant_id=$1 AND action=$2 AND key=$3',[t.id,action,uploadKey])).rows[0]?.result;});
 if(prior)return prior;
 const object=await putImage(a.tenant_id,img);
 return tenantWrite(a,'settle',['owner','staff'],async(c,t)=>{await loadBooking(c,t,id);const prior=(await c.query('SELECT result FROM idempotency WHERE tenant_id=$1 AND action=$2 AND key=$3',[t.id,action,uploadKey])).rows[0];if(prior)return prior.result;const row=(await c.query('INSERT INTO operator_evidence(tenant_id,booking_id,object_key,actor_id) VALUES($1,$2,$3,$4) RETURNING id',[t.id,id,object,a.id])).rows[0];await c.query('INSERT INTO idempotency(tenant_id,action,key,request_hash,result) VALUES($1,$2,$3,$4,$5)',[t.id,action,uploadKey,img.sha,JSON.stringify(row)]);return row;});
}
export async function getEvidence(a,id,kind){
 parse(uuid,id);const table=kind==='proof'?'payment_proofs':kind==='operator'?'operator_evidence':null;if(!table)throw new HttpError(400,'Jenis tidak valid');
 const row=(await tenantQuery(a.tenant_id,'SELECT object_key FROM '+table+' WHERE tenant_id=$1 AND id=$2',[a.tenant_id,id])).rows[0];if(!row)throw new HttpError(404,'File tidak ditemukan');return imageResponse(row.object_key);
}
const command=z.discriminatedUnion('action',[
 z.object({action:z.literal('verify'),bookingId:uuid,proofId:uuid,amount:money,reason:z.string().trim().max(500),reference:name.optional()}),
 z.object({action:z.literal('onsite'),bookingId:uuid,amount:positive,method:z.enum(['cash','bank','qris']),operationKey:key.optional(),reference:name.optional()}),
 z.object({action:z.literal('late_receipt'),bookingId:uuid,amount:positive,evidenceId:uuid,method:z.enum(['cash','bank','qris']),issue:z.enum(['late','duplicate','wrong']).optional(),reference:name.optional()}),
 z.object({action:z.literal('refund'),bookingId:uuid,obligationId:uuid,evidenceId:uuid,method:z.enum(['cash','bank','qris']),reference:name.optional()}),
 z.object({action:z.literal('refund_simple'),bookingId:uuid,obligationId:uuid}),
 z.object({action:z.literal('verify_exact'),bookingId:uuid,proofId:uuid,accept:z.boolean(),reason:z.string().trim().max(500).default('')})
]);
export async function paymentCommand(a,input){
 const parsed=parse(command,input),{reference:ignored,...payload}=parsed;
 // Stable identities are assigned by the server; retries use the same ledger reference.
 const identity=payload.proofId??payload.obligationId??payload.evidenceId??(payload.operationKey?payload.bookingId+'-'+payload.operationKey:payload.bookingId);
 const x={...payload,reference:'BOOKING-'+payload.action.toUpperCase()+'-'+identity};
 return tenantWrite(a,'settle',['owner','staff'],async(c,t)=>{
 const b=await loadBooking(c,t,x.bookingId),action='payment:'+x.action,fp=digest(JSON.stringify(x)),prior=(await c.query('SELECT request_hash,result FROM idempotency WHERE tenant_id=$1 AND action=$2 AND key=$3',[t.id,action,x.reference])).rows[0];
 if(prior){if(prior.request_hash!==fp)throw new HttpError(409,'Referensi telah dipakai');return prior.result;}
 // Compatibility for completed historical requests only. No new out-of-reservation receipts.
 if(x.action==='late_receipt')throw new HttpError(410,'Penerimaan dana di luar reservasi tidak lagi dicatat di Booking. Hubungi pengelola untuk penyelesaian di luar sistem.');
 const bal=await balances(c,t.id,b.id);
 let ledgerId=null;
 async function receipt(amount,method,proof=null){
 if(amount>Number(b.total)-bal.net)throw new HttpError(409,'Kelebihan pembayaran');
 ledgerId=(await c.query("INSERT INTO ledger(tenant_id,booking_id,kind,amount,method,proof_id,reference,operator_id) VALUES($1,$2,'receipt',$3,$4,$5,$6,$7) RETURNING id",[t.id,b.id,amount,method,proof,x.reference,a.id])).rows[0].id;
 }
 if(x.action==='verify_exact'){
 const closed=b.snapshot.flowVersion===2&&['expired','cancelled','rejected'].includes(b.status);
 if(b.status!=='proof_pending'&&!closed)throw new HttpError(409,'Tidak menunggu verifikasi');
 const p=(await c.query("SELECT * FROM payment_proofs WHERE tenant_id=$1 AND booking_id=$2 AND id=$3 AND status='pending' FOR UPDATE",[t.id,b.id,x.proofId])).rows[0];
 if(!p)throw new HttpError(409,'Bukti tidak tersedia');
 if(!x.accept&&!x.reason)throw new HttpError(400,'Alasan penolakan wajib diisi');
 const amount=Number(p.amount);
 if(x.accept){
  if(amount!==initialPaymentDue(b.upfront,bal.net))throw new HttpError(409,'Nominal bukti tidak sesuai tagihan');
  await receipt(amount,b.snapshot.method.kind,p.id);
  if(closed)await c.query("INSERT INTO refund_obligations(tenant_id,booking_id,amount,state,reason) VALUES($1,$2,$3,'due','Pembayaran reservasi yang sudah ditutup')",[t.id,b.id,amount]);
 }
 await c.query('UPDATE payment_proofs SET status=$3,reason=$4 WHERE tenant_id=$1 AND id=$2',[t.id,p.id,x.accept?'accepted':'rejected',x.reason||null]);
 if(!closed){
  const future=+b.starts_at>Date.now();
  const next=x.accept?(future&&(b.snapshot.flowVersion===2||b.snapshot.confirmation==='auto')?'confirmed':'approval_pending'):'correction';
  const hold=x.accept?null:new Date(Math.min(Date.now()+b.snapshot.retryMinutes*60000,+b.starts_at));
  await c.query('UPDATE bookings SET status=$3,hold_until=$4,updated_at=now() WHERE tenant_id=$1 AND id=$2',[t.id,b.id,next,hold]);
 }
 }else if(x.action==='verify'){
 if(b.status!=='proof_pending')throw new HttpError(409,'Tidak menunggu verifikasi');
 const p=(await c.query("SELECT * FROM payment_proofs WHERE tenant_id=$1 AND booking_id=$2 AND id=$3 AND status='pending' FOR UPDATE",[t.id,b.id,x.proofId])).rows[0];
 if(!p)throw new HttpError(409,'Bukti tidak tersedia');
 if(b.snapshot.flowVersion===2&&x.amount!==0&&x.amount!==Number(p.amount))throw new HttpError(409,'Terima nominal tagihan penuh atau tolak bukti');
 if(x.amount>Number(b.upfront)-bal.net)throw new HttpError(409,'Nominal melebihi pembayaran awal');
 if(x.amount!==Number(p.amount)&&!x.reason)throw new HttpError(400,'Alasan perbedaan wajib diisi');
 if(!x.amount&&!x.reason)throw new HttpError(400,'Alasan penolakan wajib diisi');
 if(x.amount>0)await receipt(x.amount,b.snapshot.method.kind,p.id);
 await c.query('UPDATE payment_proofs SET status=$3,reason=$4 WHERE tenant_id=$1 AND id=$2',[t.id,p.id,x.amount?'accepted':'rejected',x.reason||null]);
 const enough=bal.net+x.amount>=Number(b.upfront),future=+b.starts_at>Date.now();
 const next=enough?(future&&(b.snapshot.flowVersion===2||b.snapshot.confirmation==='auto')?'confirmed':'approval_pending'):'correction';
 const hold=next==='correction'?new Date(Math.min(Date.now()+b.snapshot.retryMinutes*60000,+b.starts_at)):next==='approval_pending'&&!enough?b.hold_until:null;
 await c.query('UPDATE bookings SET status=$3,hold_until=$4,updated_at=now() WHERE tenant_id=$1 AND id=$2',[t.id,b.id,next,hold]);
 }else if(x.action==='onsite'){
 if(!['confirmed','checked_in'].includes(b.status)||Number(b.total)-bal.net!==x.amount)throw new HttpError(409,'Pelunasan harus sebesar sisa tagihan');
 await receipt(x.amount,x.method);
 }else{
 const ob=(await c.query("SELECT * FROM refund_obligations WHERE tenant_id=$1 AND booking_id=$2 AND id=$3 AND state='due' FOR UPDATE",[t.id,b.id,x.obligationId])).rows[0];
 if(!ob||Number(ob.amount)>bal.net)throw new HttpError(409,'Refund tidak tersedia');
 if(x.action==='refund'&&!(await c.query('SELECT 1 FROM operator_evidence WHERE tenant_id=$1 AND booking_id=$2 AND id=$3',[t.id,b.id,x.evidenceId])).rowCount)throw new HttpError(400,'Bukti refund wajib diunggah');
 ledgerId=(await c.query("INSERT INTO ledger(tenant_id,booking_id,kind,amount,method,evidence_id,reference,operator_id) VALUES($1,$2,'refund',$3,$4,$5,$6,$7) RETURNING id",[t.id,b.id,ob.amount,x.action==='refund_simple'?'manual':x.method,x.evidenceId??null,x.reference,a.id])).rows[0].id;
 await c.query("UPDATE refund_obligations SET state='paid',ledger_id=$3 WHERE tenant_id=$1 AND id=$2",[t.id,ob.id,ledgerId]);
  await c.query("UPDATE bookings SET snapshot=snapshot-'refundDestination' WHERE tenant_id=$1 AND id=$2 AND NOT EXISTS(SELECT 1 FROM refund_obligations WHERE tenant_id=$1 AND booking_id=$2 AND state='due')",[t.id,b.id]);
 }
 const result={ok:true,ledgerId};await c.query('INSERT INTO idempotency(tenant_id,action,key,request_hash,result) VALUES($1,$2,$3,$4,$5)',[t.id,action,x.reference,fp,JSON.stringify(result)]);await audit(c,t.id,a.id,action,b.id);return result;
 });
}
