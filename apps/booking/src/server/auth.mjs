import {createHash,randomBytes} from 'node:crypto';
import argon2 from 'argon2';
import {db,tx,tenantLock,HttpError} from './db.mjs';
export const cookieName='mumix_booking_session';
export const digest=v=>createHash('sha256').update(v).digest('hex');
export const token=()=>randomBytes(32).toString('base64url');
export const hashPassword=v=>argon2.hash(v,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1});
export function checkOrigin(req){const expected=process.env.APP_ORIGIN;if(!expected||req.headers.get('origin')!==new URL(expected).origin)throw new HttpError(403,'Permintaan ditolak');}
export function cookieOptions(){return {httpOnly:true,secure:new URL(process.env.APP_ORIGIN).protocol==='https:',sameSite:'lax',path:'/',maxAge:28800};}
export async function login(username,password){
 if(typeof username!=='string'||typeof password!=='string'||username.length>150||password.length>256)throw new HttpError(400,'Data tidak valid');
 username=username.trim().toLowerCase();const key=digest(username);
 const throttle=await db().query(`INSERT INTO login_attempts(key,window_start,attempts) VALUES($1,now(),1)
 ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_attempts.window_start<now()-interval '15 minutes' THEN 1 ELSE login_attempts.attempts+1 END, window_start=CASE WHEN login_attempts.window_start<now()-interval '15 minutes' THEN now() ELSE login_attempts.window_start END RETURNING attempts`,[key]);
 if(throttle.rows[0].attempts>8)throw new HttpError(429,'Coba kembali nanti');
 const {rows}=await db().query('SELECT a.*,t.suspension FROM accounts a LEFT JOIN tenants t ON t.id=a.tenant_id WHERE username=$1',[username]);
 const a=rows[0];const hash=a?.password_hash??await hashPassword(token());
 const valid=await argon2.verify(hash,password);
 if(!valid||!a?.active||a.suspension==='blocked')throw new HttpError(401,'Nama pengguna atau kata sandi salah');
 const raw=token();return tx(async c=>{if(a.tenant_id){const t=await tenantLock(c,a.tenant_id);if(t.suspension==='blocked')throw new HttpError(401,'Nama pengguna atau kata sandi salah');}const latest=(await c.query('SELECT id,active,password_hash FROM accounts WHERE id=$1 FOR UPDATE',[a.id])).rows[0];if(!latest?.active||latest.password_hash!==a.password_hash)throw new HttpError(401,'Nama pengguna atau kata sandi salah');await c.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[digest(raw),a.id]);return {raw,role:a.role};});
}
export async function session(raw,roles){
 if(typeof raw!=='string'||! /^[A-Za-z0-9_-]{43}$/.test(raw))throw new HttpError(401,'Silakan masuk');
 const {rows}=await db().query(`SELECT a.id,a.role,a.tenant_id,t.suspension,t.publication,t.expires_at
 FROM sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN tenants t ON t.id=a.tenant_id
 WHERE s.token_hash=$1 AND s.expires_at>now() AND a.active AND (a.role='admin' OR t.suspension<>'blocked')`,[digest(raw)]);
 const a=rows[0];if(!a)throw new HttpError(401,'Silakan masuk');
 if(!roles.includes(a.role))throw new HttpError(403,'Akses ditolak');return {...a,sessionHash:digest(raw)};
}
export async function logout(raw){if(typeof raw==='string'&&raw.length===43)await db().query('DELETE FROM sessions WHERE token_hash=$1',[digest(raw)]);}
