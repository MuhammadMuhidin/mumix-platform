import {createHmac} from 'node:crypto';
import {isIP} from 'node:net';
import {db,HttpError} from './db.mjs';
function hash(v){const k=process.env.BOOKING_TOKEN_SECRET;if(!k||k.length<43)throw new HttpError(503,'Konfigurasi keamanan belum tersedia');return createHmac('sha256',k).update('rate:'+v).digest('hex');}
export function clientKey(req){const ip=req.headers.get('x-real-ip');return process.env.TRUST_PROXY_IP==='yes'&&ip&&isIP(ip)?ip:'untrusted-proxy';}
async function count(scope,limit,seconds){
 const result=await db().query(`INSERT INTO request_limits(key,window_start,attempts) VALUES($1,now(),1)
 ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN request_limits.window_start<=now()-($2::integer*interval '1 second') THEN 1 ELSE request_limits.attempts+1 END,
 window_start=CASE WHEN request_limits.window_start<=now()-($2::integer*interval '1 second') THEN now() ELSE request_limits.window_start END RETURNING attempts`,[hash(scope),seconds]);
 const n=result.rows[0].attempts;if(n>limit)throw new HttpError(429,'Terlalu banyak permintaan. Coba lagi nanti.');return n;
}
export async function limit(req,scope,subject,{global=3000,perIp=300,perSubject=120,seconds=300}={}){
 const g=await count(scope+':global',global,seconds);
 if(g===1){await db().query("DELETE FROM request_limits WHERE window_start<now()-interval '1 day'");await db().query("DELETE FROM login_attempts WHERE window_start<now()-interval '1 day'");}
 await count(scope+':ip:'+clientKey(req),perIp,seconds);
 if(subject)await count(scope+':subject:'+subject,perSubject,seconds);
}
