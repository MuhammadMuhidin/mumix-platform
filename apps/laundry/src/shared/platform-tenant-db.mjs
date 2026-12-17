// Synced from packages/shared-platform. Run packages/shared-platform/sync.py.
// Shared transaction boundary for new independent PostgreSQL products.
// The application supplies a Pool and canonical session primitives; no shared connection or database.
export class HttpError extends Error {
 constructor(status,message){super(message);this.status=status;}
}
const denied=()=>new HttpError(403,'Akses ditolak.');
export function createTenantDatabase({Pool,digest,tokenPattern,env=process.env}){
 const pools=new Map();
 function db(boundary){
  if(!['control','tenant'].includes(boundary))throw new TypeError('Unknown database boundary');
  const key=boundary==='control'?'CONTROL_DATABASE_URL':'TENANT_DATABASE_URL',url=env[key];
  if(typeof url!=='string'||!url.startsWith('postgresql://'))throw new Error(key+' required');
  if(env.CONTROL_DATABASE_URL===env.TENANT_DATABASE_URL)throw new Error('Database credentials must be isolated');
  if(!pools.has(boundary))pools.set(boundary,new Pool({connectionString:url,max:6,connectionTimeoutMillis:5000,statement_timeout:8000}));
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
 return {db,tx,principal,adminTask,tenantTask,once,audit};
}
