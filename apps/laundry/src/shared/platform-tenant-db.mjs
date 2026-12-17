// Synced from packages/shared-platform. Run packages/shared-platform/sync.py.
// Shared transaction boundary for new independent PostgreSQL products.
// The application supplies a Pool and canonical session primitives; no shared connection or database.
export class HttpError extends Error {
 constructor(status,message){super(message);this.status=status;}
}
const denied=()=>new HttpError(403,'Akses ditolak.');
export function createTenantDatabase({product,Pool,digest,tokenPattern,env=process.env}){
 const pools=new Map();
 function runtimeUrl(boundary){
  let url;
  try{url=new URL(env[boundary.toUpperCase()+'_DATABASE_URL']);}
  catch{throw new Error('Invalid runtime database URL');}
  if(!['kos','laundry','absen'].includes(product)||url.protocol!=='postgresql:'||!url.hostname||
     url.username!==product+'_'+boundary||!url.password||url.pathname.length<2||url.search||url.hash){
   throw new Error('Invalid runtime database identity');
  }
  return url;
 }
 async function runtimeRoleReady(){
  for(const boundary of ['control','tenant']){
   const {rows:[row]}=await db(boundary).query(`SELECT current_user=$1
    AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication
      OR EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid OR roleid=r.oid)
      OR has_schema_privilege('public','CREATE')
      OR has_database_privilege(current_database(),'CREATE,TEMP'))
    AND (SELECT count(*) FROM pg_class c WHERE c.relnamespace='public'::regnamespace
      AND c.relname IN ('business_audit','business_requests')
      AND c.relowner=$2::regrole AND c.relrowsecurity AND c.relforcerowsecurity
      AND EXISTS(SELECT FROM pg_policy p WHERE p.polrelid=c.oid AND p.polname='tenant_insert'
        AND p.polwithcheck IS NOT NULL AND p.polroles=ARRAY[$3::text::regrole::oid])
      AND NOT has_table_privilege(c.oid,'DELETE,TRUNCATE,TRIGGER')
      AND CASE WHEN current_user=$3::text THEN has_table_privilege(c.oid,'SELECT') AND has_table_privilege(c.oid,'INSERT')
        ELSE NOT has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES') END)=2
    AND NOT has_any_column_privilege('public.business_audit','UPDATE')
    AS safe FROM pg_roles r WHERE rolname=current_user`,[product+'_'+boundary,product+'_migrator',product+'_tenant']);
   if(row?.safe!==true)return false;
  }
  return true;
 }
 function db(boundary){
  if(!['control','tenant'].includes(boundary))throw new TypeError('Unknown database boundary');
  if(!pools.has(boundary)){
   const control=runtimeUrl('control'),tenant=runtimeUrl('tenant');
   if(control.host!==tenant.host||control.pathname!==tenant.pathname||
      decodeURIComponent(control.password)===decodeURIComponent(tenant.password))throw new Error('Database credentials must be isolated on one database');
   pools.set(boundary,new Pool({connectionString:boundary==='control'?control.href:tenant.href,max:6,connectionTimeoutMillis:5000,statement_timeout:8000}));
  }
  return pools.get(boundary);
 }
 async function tx(boundary,work,{readOnly=false}={}){
  const c=await db(boundary).connect();let discard=false;
  try{
   await c.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN ISOLATION LEVEL READ COMMITTED');
   await c.query("SELECT set_config('mumix.tenant_id','',true),set_config('mumix.session_hash','',true)");
   const result=await work(c);await c.query('COMMIT');return result;
  }catch(e){try{await c.query('ROLLBACK');}catch{discard=true;}throw e;}finally{c.release(discard);}
 }
 async function principal(c,raw){
  if(typeof raw!=='string'||!tokenPattern.test(raw))return null;
  return (await c.query('SELECT account_id,role::text,tenant_id,must_change_password,entitled FROM principal($1)',[digest(raw)])).rows[0]??null;
 }
 async function adminTask(raw,work){
  return tx('control',async c=>{
   const a=await principal(c,raw);
   if(!a||a.role!=='ADMIN'||a.tenant_id!==null||a.must_change_password)throw denied();
   return work(c,a);
  });
 }
 async function tenantTask(raw,{write=false,owner=false,roles=undefined},work){
  return tx('tenant',async c=>{
   const a=await principal(c,raw);
   const valid=x=>x&&x.role!=='ADMIN'&&x.tenant_id&&!x.must_change_password&&(!owner||x.role==='OWNER')&&(!roles||roles.includes(x.role))&&(!write||x.entitled===true);
   if(!valid(a))throw denied();
   await c.query("SELECT set_config('mumix.tenant_id',$1,true),set_config('mumix.session_hash',$2,true)",[a.tenant_id,digest(raw)]);
   if(write){
    const locked=(await c.query('SELECT lock_operational_outlet($1) AS ok',[a.tenant_id])).rows[0];
    if(locked?.ok!==true)throw denied();
    const current=await principal(c,raw);
    if(!valid(current)||current.account_id!==a.account_id||current.tenant_id!==a.tenant_id||current.role!==a.role)throw denied();
   }
   return work(c,a);
  },{readOnly:!write});
 }
 async function once(c,a,operation,key,input,work){
  const fingerprint=digest(JSON.stringify(input));
  const p=[a.tenant_id,a.account_id,operation,key,fingerprint];
  const inserted=await c.query('INSERT INTO business_requests(tenant_id,actor_id,operation,key,fingerprint) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING key',p);
  if(!inserted.rowCount){
   const old=(await c.query('SELECT fingerprint,result FROM business_requests WHERE tenant_id=$1 AND actor_id=$2 AND operation=$3 AND key=$4',p.slice(0,4))).rows[0];
   if(!old||old.fingerprint!==fingerprint)throw new HttpError(409,'Permintaan berbeda.');
   return old.result;
  }
  const result=await work();
  await c.query('UPDATE business_requests SET result=$5 WHERE tenant_id=$1 AND actor_id=$2 AND operation=$3 AND key=$4',[...p.slice(0,4),JSON.stringify(result)]);
  return result;
 }
 async function audit(c,a,action,id,detail={}){
  await c.query('INSERT INTO business_audit(tenant_id,actor_id,action,object_id,detail) VALUES($1,$2,$3,$4,$5)',[a.tenant_id,a.account_id,action,id,JSON.stringify(detail)]);
 }
 return {db,runtimeRoleReady,tx,principal,adminTask,tenantTask,once,audit};
}
