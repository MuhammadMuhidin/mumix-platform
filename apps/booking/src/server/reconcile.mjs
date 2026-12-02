import {db,tx,tenantLock,audit} from './db.mjs';
import {expireHolds} from './engine.mjs';
import {endBooking} from './lifecycle.mjs';
// Only call within the tenant lock. No external IO or payment fabrication.
export async function reconcileTenant(c,t,{limit=100}={}){
 if(t.suspension==='blocked')return;
 await expireHolds(c,t.id);
 const candidates=(await c.query(`SELECT b.* FROM bookings b WHERE b.tenant_id=$1 AND b.status='confirmed' AND b.ends_at<=now()
 AND NOT EXISTS(SELECT 1 FROM payment_proofs p WHERE p.tenant_id=b.tenant_id AND p.booking_id=b.id AND p.status IN ('pending','pending_scan'))
 AND NOT EXISTS(SELECT 1 FROM cancellation_requests x WHERE x.tenant_id=b.tenant_id AND x.booking_id=b.id AND x.state='pending')
 AND NOT EXISTS(SELECT 1 FROM reschedules x WHERE x.tenant_id=b.tenant_id AND x.booking_id=b.id AND x.state='pending')
 ORDER BY b.ends_at,b.id LIMIT $2 FOR UPDATE`,[t.id,limit])).rows;
 for(const b of candidates)await endBooking(c,t,b,null,'no_show','Jadwal berakhir tanpa check-in (otomatis)');
 const completed=(await c.query(`WITH eligible AS (
 SELECT b.id FROM bookings b WHERE b.tenant_id=$1 AND b.status='checked_in' AND b.ends_at<=now() AND b.checked_in_at IS NOT NULL
 AND b.snapshot->'policy'->>'autoComplete'='true'
 AND b.total<=coalesce((SELECT sum(CASE WHEN l.kind='receipt' THEN l.amount ELSE -l.amount END) FROM ledger l WHERE l.tenant_id=b.tenant_id AND l.booking_id=b.id),0)
 AND NOT EXISTS(SELECT 1 FROM refund_obligations o WHERE o.tenant_id=b.tenant_id AND o.booking_id=b.id AND o.state='due')
 AND NOT EXISTS(SELECT 1 FROM payment_proofs p WHERE p.tenant_id=b.tenant_id AND p.booking_id=b.id AND p.status IN ('pending','pending_scan'))
 ORDER BY b.ends_at,b.id LIMIT $2 FOR UPDATE
 ) UPDATE bookings b SET status='completed',completed_at=now(),updated_at=now() FROM eligible e WHERE b.tenant_id=$1 AND b.id=e.id RETURNING b.id`,[t.id,limit])).rows;
 for(const b of completed)await audit(c,t.id,null,'complete',b.id,{automatic:true});
 await c.query(`UPDATE allocations a SET active=false FROM bookings b WHERE a.tenant_id=$1 AND b.tenant_id=a.tenant_id AND b.id=a.booking_id AND a.active AND a.ends_at<=now() AND b.status IN ('completed','checked_in')`,[t.id]);
}
export async function reconcileSweep(){
 let cursor=null,failed=0,processed=0;
 do{
  const rows=(await db().query("SELECT id FROM tenants WHERE suspension<>'blocked' AND ($1::uuid IS NULL OR id>$1) ORDER BY id LIMIT 50",[cursor])).rows;
  if(!rows.length)break;
  for(const {id} of rows){
   try{await tx(async c=>reconcileTenant(c,await tenantLock(c,id)));processed++;}
   catch(e){failed++;console.error('booking_reconcile_tenant_failed',e?.code??e?.name??'Error');}
  }
  cursor=rows.at(-1).id;
  if(rows.length<50)break;
 }while(true);
 if(failed)throw Error('Booking reconciliation failed for '+failed+' tenant(s)');
 return processed;
}
export function startReconciliation(){
 if(globalThis.__bookingReconcileStarted)return;
 globalThis.__bookingReconcileStarted=true;
 const run=async()=>{
  try{const tenants=await reconcileSweep();console.info(JSON.stringify({event:'booking_reconcile_success',tenants,at:new Date().toISOString()}));}
  catch(e){console.error('booking_reconcile_failed',e?.code??e?.name??'Error');}
  finally{setTimeout(run,60000).unref();}
 };
 setTimeout(run,1000).unref();
}
