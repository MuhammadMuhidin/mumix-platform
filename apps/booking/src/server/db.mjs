import pg from 'pg';
let pool;
export function db(){if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL required');return pool??=new pg.Pool({connectionString:process.env.DATABASE_URL,max:10,statement_timeout:15000});}
export async function tx(work,{readOnly=false}={}){

 const c=await db().connect();let discarded=false;
 try{await c.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN'); await c.query("SELECT set_config('booking.tenant_id','',true)"); const result=await work(c);await c.query('COMMIT');return result;}
 catch(e){try{await c.query('ROLLBACK');}catch{discarded=true;c.release(true);}throw e;}finally{if(!discarded)c.release();}
}
// Never change a transaction from one tenant to another. No global bypass.
export async function tenantScope(c,id){
 if(typeof id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw new HttpError(403,'Akses ditolak');
 const current=(await c.query("SELECT current_setting('booking.tenant_id',true) AS tenant")).rows[0]?.tenant;
 if(current&&current!==id.toLowerCase())throw new HttpError(403,'Akses ditolak');
 await c.query("SELECT set_config('booking.tenant_id',$1,true)",[id.toLowerCase()]);
}
export async function tenantQuery(id,sql,values){return tx(async c=>{await tenantScope(c,id);return c.query(sql,values);},{readOnly:true});}
export async function tenantLock(c,id){await tenantScope(c,id);const {rows}=await c.query('SELECT * FROM tenants WHERE id=$1 FOR UPDATE',[id]);if(!rows[0])throw new HttpError(404,'Tidak ditemukan');return rows[0];}
export class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
export async function audit(c,tenant,actor,action,entity=null,detail={}){await c.query('INSERT INTO audit_events(tenant_id,actor_id,action,entity_id,detail) VALUES($1,$2,$3,$4,$5)',[tenant,actor,action,entity,JSON.stringify(detail)]);}

// Shared by readiness and disposable runtime-role regression tests.
export async function runtimeRoleReady(){
 const {rows}=await db().query(`SELECT (rolname='booking_runtime' AND NOT rolsuper AND NOT rolbypassrls
   AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication
   AND NOT pg_has_role(current_user,'booking_migrator','MEMBER')
   AND NOT has_schema_privilege(current_user,'public','CREATE')
   AND to_regclass('public.tenants') IS NOT NULL
   AND has_table_privilege(current_user,'public.tenants','SELECT')
   AND (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=ANY(ARRAY['services', 'resources', 'service_resources', 'service_sessions', 'session_resources', 'blocks', 'payment_methods', 'bookings', 'reschedules', 'allocations', 'payment_proofs', 'operator_evidence', 'ledger', 'refund_obligations', 'cancellation_requests', 'idempotency', 'media_assets'])
        AND c.relrowsecurity AND c.relforcerowsecurity
        AND NOT pg_has_role(current_user,c.relowner,'MEMBER')
        AND EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid AND p.polname='booking_tenant_scope'
          AND p.polqual IS NOT NULL AND p.polwithcheck IS NOT NULL AND p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='booking_runtime')]))= 17
   AND EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE p.oid=to_regprocedure('public.resolve_private_booking(text)')
       AND n.nspname='public' AND p.prosecdef
       AND pg_get_userbyid(p.proowner)='booking_migrator'
       AND has_function_privilege(current_user,p.oid,'EXECUTE'))
   AND NOT has_table_privilege(current_user,'public.ledger','UPDATE,DELETE,TRUNCATE,TRIGGER')
   AND NOT has_table_privilege(current_user,'public.audit_events','UPDATE,DELETE,TRUNCATE,TRIGGER')) AS safe FROM pg_roles WHERE rolname=current_user`);
 return rows[0]?.safe===true;
}
