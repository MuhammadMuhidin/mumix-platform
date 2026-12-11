import {db} from '../../../server/db.mjs';
import {reply} from '../../../server/http.mjs';
import {storageReady} from '../../../server/media.mjs';
export const dynamic='force-dynamic';
export async function GET(){
 try{
  const {rows}=await db().query(`SELECT (rolname='booking_runtime' AND NOT rolsuper AND NOT rolbypassrls
   AND NOT rolcreaterole AND NOT rolcreatedb
   AND NOT pg_has_role(current_user,'booking_migrator','MEMBER')
   AND NOT has_schema_privilege(current_user,'public','CREATE')
   AND to_regclass('public.tenants') IS NOT NULL
   AND has_table_privilege(current_user,'public.tenants','SELECT')) AS safe FROM pg_roles WHERE rolname=current_user`);
  if(rows[0]?.safe!==true)throw Error('Database runtime privilege check failed');
  await storageReady();
  return reply({ok:true});
 }catch{return reply({ok:false},503);}
}
