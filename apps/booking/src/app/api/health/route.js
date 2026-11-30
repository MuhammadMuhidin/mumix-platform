import {db} from '../../../server/db.mjs';
import {reply} from '../../../server/http.mjs';
import {scan,storageReady} from '../../../server/media.mjs';
export const dynamic='force-dynamic';
export async function GET(){try{await Promise.all([db().query('SELECT 1 FROM tenants LIMIT 1'),storageReady(),scan(Buffer.from('booking-health'))]);return reply({ok:true});}catch{return reply({ok:false},503);}}
