import {db} from '../../../../server/db.mjs';
import {reply} from '../../../../server/http.mjs';
export const dynamic='force-dynamic';
export async function GET(){try{for(const boundary of ['control','tenant']){const r=(await db(boundary).query("SELECT current_user AS role,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication,pg_has_role(current_user,$1,'MEMBER') AS migrator FROM pg_roles WHERE rolname=current_user",['laundry_migrator'])).rows[0];if(!r||r.role!=='laundry_'+boundary||r.rolsuper||r.rolbypassrls||r.rolcreaterole||r.rolcreatedb||r.rolreplication||r.migrator)throw Error('unsafe role');}return reply({ok:true});}catch{return reply({ok:false},503);}}
