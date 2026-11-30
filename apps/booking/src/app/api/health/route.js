import {db} from '../../../server/db.mjs';
import {reply} from '../../../server/http.mjs';
export async function GET(){try{await db().query('SELECT 1 FROM tenants LIMIT 1');return reply({ok:true});}catch{return reply({ok:false},503);}}
