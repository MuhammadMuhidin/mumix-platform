import {db,HttpError} from './db.mjs';
import {digest,tokenPattern} from '../shared/platform-security.mjs';
import {z,parse} from './input.mjs';
const product='kos';
async function count(key,max){
 const r=await db('control').query("INSERT INTO rate_windows(key,expires_at,hits) VALUES($1,clock_timestamp()+interval '5 minutes',1) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN rate_windows.expires_at<=clock_timestamp() THEN 1 ELSE least(rate_windows.hits+1,1000000) END,expires_at=CASE WHEN rate_windows.expires_at<=clock_timestamp() THEN excluded.expires_at ELSE rate_windows.expires_at END RETURNING hits",[digest(product+':portal:'+key)]);
 if(r.rows[0].hits>max)throw new HttpError(429,'Coba kembali nanti.');
 if(r.rows[0].hits===1)await db('control').query('DELETE FROM rate_windows WHERE key IN (SELECT key FROM rate_windows WHERE expires_at<=clock_timestamp() LIMIT 100)');
}
export async function portalLimit(ip,subject){await count('global',3000);await count('ip:'+ip,ip==='untrusted'?500:100);if(subject)await count('subject:'+subject,120);}
export async function privateStatus(raw,ip){
 const x=parse(z.strictObject({token:z.string().regex(tokenPattern),page:z.number().int().min(1).max(100000).default(1)}),raw);
 const hash=digest(x.token);await portalLimit(ip,hash);
 const r=(await db('control').query('SELECT kos_private_lease($1,$2) AS doc',[hash,x.page])).rows[0]?.doc;
 if(!r)throw new HttpError(404,'Tidak tersedia.');
 r.hasNext=r.invoices.length>25;r.invoices=r.invoices.slice(0,25);
 return r;
}
export async function publicRooms(slug,page,ip){const x=parse(z.strictObject({slug:z.string().min(3).max(63).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),page:z.number().int().min(1).max(100000)}),{slug,page});await portalLimit(ip,digest(slug));const r=(await db('control').query('SELECT kos_public_rooms($1,$2) AS doc',[x.slug,x.page])).rows[0]?.doc;if(!r)throw new HttpError(404,'Tidak tersedia.');r.hasNext=r.rooms.length>25;r.rooms=r.rooms.slice(0,25);return r;}
