import pg from 'pg';
const pools=new Map();
const boundaries=['control','tenant','public'];
export function db(boundary='control'){
 if(!boundaries.includes(boundary))throw Error('Unknown database boundary');
 if(!pools.has(boundary)){
  const connectionString=process.env[boundary.toUpperCase()+'_DATABASE_URL'];
  if(!connectionString)throw Error('Missing Booking '+boundary+' URL');
  const url=new URL(connectionString);
  if(url.username!=='booking_'+boundary||!url.password||url.search)throw Error('Invalid Booking '+boundary+' identity');
  pools.set(boundary,new pg.Pool({connectionString,max:6,connectionTimeoutMillis:5000,statement_timeout:15000}));
 }
 return pools.get(boundary);
}
export async function closePools(){await Promise.all([...pools.values()].map(p=>p.end()));pools.clear();}
export const controlTx=(work,options={})=>tx(work,{...options,boundary:'control'});
export const publicTx=(work,options={})=>tx(work,{...options,boundary:'public'});
export async function tx(work,{readOnly=false,boundary='tenant',slug=''}={}){
 const c=await db(boundary).connect();let discard=false;
 try{
  await c.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
  if(boundary==='public')await c.query('SET LOCAL search_path=pg_catalog,booking_api');
  await c.query("SELECT set_config('booking.tenant_id','',true),set_config('booking.digest','',true),set_config('booking.request_key','',true),set_config('booking.slug',$1,true)",[slug??'']);
  const result=await work(c);
  await c.query('COMMIT');return result;
 }catch(e){try{await c.query('ROLLBACK');}catch{discard=true;}throw e;}finally{c.release(discard);}
}
// Never change a transaction from one tenant to another. No global bypass.
export async function tenantScope(c,id){
 if(typeof id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw new HttpError(403,'Akses ditolak');
 const current=(await c.query("SELECT current_setting('booking.tenant_id',true) AS tenant")).rows[0]?.tenant;
 if(current&&current!==id.toLowerCase())throw new HttpError(403,'Akses ditolak');
 await c.query("SELECT set_config('booking.tenant_id',$1,true)",[id.toLowerCase()]);
}
export async function tenantQuery(id,sql,values){return tx(async c=>{await tenantScope(c,id);return c.query(sql,values);},{readOnly:true});}
export async function tenantLock(c,id){await tenantScope(c,id);const {rows}=await c.query(c.user==='booking_public'?'SELECT * FROM booking_api.lock_tenant($1)':'SELECT * FROM tenants WHERE id=$1 FOR UPDATE',[id]);if(!rows[0])throw new HttpError(404,'Tidak ditemukan');return rows[0];}
export class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
export async function audit(c,tenant,actor,action,entity=null,detail={}){await c.query('INSERT INTO audit_events(tenant_id,actor_id,action,entity_id,detail) VALUES($1,$2,$3,$4,$5)',[tenant,actor,action,entity,JSON.stringify(detail)]);}

// Validate through each actual pool. The operator checks the grants before
// retiring the old login, then runs the same checks with retirement required.
export async function runtimeRoleReady({beforeRetirement=false}={}){
 const checks=await Promise.all(boundaries.map(async boundary=>{
  const {rows:[row]}=await db(boundary).query(`SELECT current_user=$1 AND NOT
   (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication
    OR EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid OR roleid=r.oid)
    OR has_schema_privilege(current_user,'public','CREATE')
    OR has_schema_privilege(current_user,'booking_api','CREATE')
    OR has_database_privilege(current_user,current_database(),'CREATE,TEMP'))
   AND NOT EXISTS(SELECT FROM pg_roles old WHERE old.rolname='booking_runtime'
     AND (has_schema_privilege(old.oid,'public','USAGE') OR
          (NOT $2 AND (old.rolcanlogin OR has_database_privilege(old.oid,current_database(),'CONNECT')))))
   AND (SELECT count(*) FROM pg_class c WHERE c.relnamespace='public'::regnamespace
     AND c.relname=ANY(ARRAY['services','resources','service_resources','service_sessions','session_resources','blocks',
      'payment_methods','bookings','reschedules','allocations','payment_proofs','operator_evidence','ledger',
      'refund_obligations','cancellation_requests','idempotency','media_assets'])
     AND c.relrowsecurity AND c.relforcerowsecurity AND c.relowner='booking_migrator'::regrole
     AND EXISTS (SELECT FROM pg_policy p WHERE p.polrelid=c.oid AND p.polname='booking_tenant_scope'
       AND p.polqual IS NOT NULL AND p.polwithcheck IS NOT NULL AND p.polroles=ARRAY['booking_tenant'::regrole::oid])
     AND CASE WHEN current_user='booking_tenant' THEN has_table_privilege(c.oid,'SELECT')
              ELSE NOT (has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
                        OR has_table_privilege(c.oid,'DELETE,TRUNCATE,TRIGGER')) END)=17
   AND NOT has_table_privilege('public.ledger','UPDATE,DELETE,TRUNCATE,TRIGGER')
   AND NOT has_table_privilege('public.audit_events','UPDATE,DELETE,TRUNCATE,TRIGGER')
   AND CASE current_user
    WHEN 'booking_control' THEN has_table_privilege('public.sessions','INSERT') AND has_table_privilege('public.notification_outbox','UPDATE')
    WHEN 'booking_tenant' THEN has_table_privilege('public.ledger','INSERT') AND has_function_privilege('public.valid_operator(uuid,text,text)','EXECUTE')
    WHEN 'booking_public' THEN has_table_privilege('booking_api.bookings','SELECT')
      AND has_column_privilege('booking_api.new_requests','result','INSERT')
      AND NOT has_any_column_privilege('booking_api.idempotency','INSERT,UPDATE')
      AND has_function_privilege('public.resolve_private_booking(text)','EXECUTE')
      AND NOT has_any_column_privilege('public.accounts','SELECT,INSERT,UPDATE')
    ELSE false END
   AND EXISTS (SELECT FROM pg_proc p WHERE p.oid='public.resolve_private_booking(text)'::regprocedure
    AND p.prosecdef AND p.proowner='booking_migrator'::regrole)
   AS safe FROM pg_roles r WHERE rolname=current_user`,['booking_'+boundary,beforeRetirement]);
  return row?.safe===true;
 }));
 return checks.every(Boolean);
}
