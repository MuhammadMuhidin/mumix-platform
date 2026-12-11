import pg from 'pg';
let pool;
export function db(){if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL required');return pool??=new pg.Pool({connectionString:process.env.DATABASE_URL,max:10,statement_timeout:15000});}
export async function tx(work){
 const c=await db().connect();
 try{await c.query('BEGIN'); const result=await work(c);await c.query('COMMIT');return result;}
 catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
export async function tenantLock(c,id){const {rows}=await c.query('SELECT * FROM tenants WHERE id=$1 FOR UPDATE',[id]);if(!rows[0])throw new HttpError(404,'Tidak ditemukan');return rows[0];}
export class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
export async function audit(c,tenant,actor,action,entity=null,detail={}){await c.query('INSERT INTO audit_events(tenant_id,actor_id,action,entity_id,detail) VALUES($1,$2,$3,$4,$5)',[tenant,actor,action,entity,JSON.stringify(detail)]);}

// Shared by readiness and disposable runtime-role regression tests.
export async function runtimeRoleReady(){
 const {rows}=await db().query(`SELECT (rolname='booking_runtime' AND NOT rolsuper AND NOT rolbypassrls
   AND NOT rolcreaterole AND NOT rolcreatedb
   AND NOT pg_has_role(current_user,'booking_migrator','MEMBER')
   AND NOT has_schema_privilege(current_user,'public','CREATE')
   AND to_regclass('public.tenants') IS NOT NULL
   AND has_table_privilege(current_user,'public.tenants','SELECT')) AS safe FROM pg_roles WHERE rolname=current_user`);
 return rows[0]?.safe===true;
}
