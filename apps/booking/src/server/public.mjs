import {tx,publicTx,tenantLock,tenantScope,HttpError} from './db.mjs';
import {digest} from './auth.mjs';
import {expireHolds} from './engine.mjs';
import {assertAccess} from './tenant.mjs';
import {access} from '../domain/state.mjs';
import {policyView,ledgerDocumentKind} from '../domain/reservation-policy.mjs';
import {bookingToken} from './booking-token.mjs';
export async function publicCatalog(slug,a=null,connection=null){
 if(!connection)return (a?tx:publicTx)(c=>publicCatalog(slug,a,c),{readOnly:true,slug});
 if(a)await tenantScope(connection,a.tenant_id);
 const result=await connection.query(a?'SELECT * FROM tenants WHERE id=$1':"SELECT * FROM tenants WHERE slug=$1 AND publication<>'draft' AND suspension<>'blocked'",[a?a.tenant_id:slug]);
 const t=result.rows[0];if(!t||t.suspension==='blocked')throw new HttpError(404,'Usaha tidak ditemukan');
 await tenantScope(connection,t.id);
 const s=await connection.query('SELECT id,name,confirmation,payment_mode,duration_min,duration_max,duration_step,buffer_before,buffer_after,min_participants,max_participants,price,config FROM services WHERE tenant_id=$1 AND active ORDER BY name LIMIT 500',[t.id]);
 const g=await connection.query('SELECT g.service_id,g.group_key,g.selection,r.id,r.name,r.kind FROM service_resources g JOIN resources r ON r.tenant_id=g.tenant_id AND r.id=g.resource_id WHERE g.tenant_id=$1 AND r.active ORDER BY r.name',[t.id]);
 const ss=await connection.query('SELECT id,service_id,resource_id,starts_at,ends_at,capacity FROM service_sessions WHERE tenant_id=$1 AND active AND starts_at>now() ORDER BY starts_at LIMIT 500',[t.id]);
 const m=await connection.query('SELECT id,kind,label FROM payment_methods WHERE tenant_id=$1 AND active ORDER BY label',[t.id]);
 const assets=await connection.query("SELECT id,purpose,service_id,resource_id FROM media_assets WHERE tenant_id=$1 AND active AND purpose<>'qris'",[t.id]);
 // Only public business-wide closure intervals, never reasons, resource IDs or private booking details.
 const closures=await connection.query("SELECT lower(period) AS starts_at,upper(period) AS ends_at FROM unnest((SELECT range_agg(tstzrange(starts_at,ends_at,'[)')) FROM blocks WHERE tenant_id=$1 AND resource_id IS NULL AND ends_at>now()-interval '1 day' AND starts_at<now()+($2::int+2880)*interval '1 minute')) AS merged(period) ORDER BY starts_at",[t.id,t.config.leadMax??525600]);
 return {tenant:{name:t.name,slug:t.slug,assets:assets.rows.filter(x=>['logo','cover'].includes(x.purpose)),timezone:t.timezone,description:t.config.description,address:t.config.address,contact:t.config.contact,maps:t.config.maps,accent:t.config.accent,schedule:t.config.schedule,leadMin:t.config.leadMin,leadMax:t.config.leadMax,lateMinutes:t.config.lateMinutes??15,earlyMinutes:t.config.earlyMinutes??15,closures:closures.rows},accepting:access({suspension:t.suspension,expiresAt:t.expires_at?.toISOString(),publication:t.publication},a?'manual_book':'public_book',Date.now()),
 services:s.rows.map(x=>({id:x.id,name:x.name,assetId:assets.rows.find(a=>a.service_id===x.id)?.id??null,confirmation:x.confirmation,paymentMode:x.payment_mode,min:x.duration_min,max:x.duration_max,step:x.duration_step,bufferBefore:x.buffer_before,bufferAfter:x.buffer_after,minParticipants:x.min_participants,maxParticipants:x.max_participants,price:x.price,pricing:x.config.pricing,perParticipant:x.config.perParticipant,fields:[],description:x.config.description,...policyView(x.config),settleBefore:x.config.settleBefore,groups:g.rows.filter(y=>y.service_id===x.id).map(y=>({key:y.group_key,selection:y.selection,id:y.id,name:y.name,kind:y.kind,assetId:assets.rows.find(a=>a.resource_id===y.id)?.id??null})),sessions:ss.rows.filter(y=>y.service_id===x.id)})),methods:m.rows};
}
export async function privateBooking(c,raw,{lock=false}={}){
 if(typeof raw!=='string'||! /^[A-Za-z0-9_-]{43}$/.test(raw))throw new HttpError(404,'Reservasi tidak ditemukan');
 const hash=digest(raw);
 await c.query("SELECT set_config('booking.digest',$1,true)",[hash]);
 const found=(await c.query('SELECT tenant_id,id FROM public.resolve_private_booking($1)',[hash])).rows[0];
 if(!found)throw new HttpError(404,'Reservasi tidak ditemukan');
 await tenantScope(c,found.tenant_id);
 const t=lock?await tenantLock(c,found.tenant_id):(await c.query('SELECT * FROM tenants WHERE id=$1',[found.tenant_id])).rows[0];
 assertAccess(t,'read');if(lock)await expireHolds(c,t.id);
 const b=(await c.query('SELECT * FROM bookings WHERE tenant_id=$1 AND id=$2 AND private_token_hash=$3',[t.id,found.id,hash])).rows[0];
 if(!b)throw new HttpError(404,'Reservasi tidak ditemukan');return {t,b};
}
export async function status(raw){
 return publicTx(async c=>{const {t,b}=await privateBooking(c,raw,{lock:true});
 const l=await c.query("SELECT id,kind,amount,method,created_at,(kind='receipt' AND evidence_id IS NOT NULL) AS additional FROM ledger WHERE tenant_id=$1 AND booking_id=$2 ORDER BY created_at,id",[t.id,b.id]);
 const p=await c.query('SELECT id,amount,status,reason,created_at FROM payment_proofs WHERE tenant_id=$1 AND booking_id=$2 ORDER BY created_at,id',[t.id,b.id]);
 const refunds=await c.query('SELECT id,amount,state,reason FROM refund_obligations WHERE tenant_id=$1 AND booking_id=$2',[t.id,b.id]);
 const changes=await c.query('SELECT id,state,starts_at,ends_at,total,hold_until FROM reschedules WHERE tenant_id=$1 AND booking_id=$2 ORDER BY starts_at',[t.id,b.id]);
 const cancellations=await c.query('SELECT id,state,reason,created_at FROM cancellation_requests WHERE tenant_id=$1 AND booking_id=$2 ORDER BY created_at',[t.id,b.id]);
 const received=l.rows.filter(x=>x.kind==='receipt').reduce((n,x)=>n+Number(x.amount),0),refunded=l.rows.filter(x=>x.kind==='refund').reduce((n,x)=>n+Number(x.amount),0);
 return {id:b.id,flowVersion:b.snapshot.flowVersion??1,confirmedAt:b.confirmed_at,tenantName:t.name,timezone:b.snapshot.timezone,service:b.snapshot.serviceName,customerName:b.customer_name,status:b.status,start:b.starts_at,end:b.ends_at,holdUntil:b.hold_until,participants:b.participants,total:Number(b.total),upfront:Number(b.upfront),received,refunded,method:b.snapshot.method,confirmation:b.snapshot.confirmation,settleBefore:b.snapshot.policy.settleBefore,...policyView(b.snapshot.policy),refundDestination:refunds.rows.some(r=>r.state==='due')?b.snapshot.refundDestination??null:null,allocations:b.snapshot.allocations.map(x=>({name:x.name})),payments:l.rows.map(row=>({...row,documentKind:ledgerDocumentKind(row)})),proofs:p.rows,refunds:refunds.rows,changes:changes.rows,cancellations:cancellations.rows,lateMinutes:b.snapshot.lateMinutes,earlyMinutes:b.snapshot.earlyMinutes??15,checkinCode:b.status==='confirmed'&&Date.now()<+b.ends_at?bookingToken(b.id,'checkin'):null};
 });
}
