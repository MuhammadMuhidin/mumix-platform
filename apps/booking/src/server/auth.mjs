import {createHash,randomBytes} from 'node:crypto';
import argon2 from 'argon2';
import {db,tx,tenantLock,HttpError,audit} from './db.mjs';
import {ssoRequired} from './admin-sso.mjs';
export const cookieName='mumix_booking_session';
export const adminSessionCookie='__Host-mumix-booking-admin';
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
 if(!valid||!a?.active||(a.role==='admin'&&ssoRequired())||a.suspension==='blocked'||(a.must_change_password&&(!a.temporary_password_expires_at||new Date(a.temporary_password_expires_at)<=new Date())))throw new HttpError(401,'Nama pengguna atau kata sandi salah');
 const raw=token();return tx(async c=>{if(a.tenant_id){const t=await tenantLock(c,a.tenant_id);if(t.suspension==='blocked')throw new HttpError(401,'Nama pengguna atau kata sandi salah');}const latest=(await c.query('SELECT id,active,password_hash,must_change_password,temporary_password_expires_at,role FROM accounts WHERE id=$1 FOR UPDATE',[a.id])).rows[0];if(!latest?.active||(latest.role==='admin'&&(ssoRequired()||(await c.query('SELECT 1 FROM admin_sso_bindings WHERE account_id=$1',[a.id])).rowCount))||latest.password_hash!==a.password_hash||(latest.must_change_password&&(!latest.temporary_password_expires_at||new Date(latest.temporary_password_expires_at)<=new Date())))throw new HttpError(401,'Nama pengguna atau kata sandi salah');await c.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[digest(raw),a.id]);return {raw,role:a.role};});
}
export async function session(raw,roles,allowPasswordChange=false){
 if(typeof raw!=='string'||! /^[A-Za-z0-9_-]{43}$/.test(raw))throw new HttpError(401,'Silakan masuk');
 const {rows}=await db().query(`SELECT a.id,a.role,a.tenant_id,a.must_change_password,a.temporary_password_expires_at,t.suspension,t.publication,t.expires_at,s.sso_sid
 FROM sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN tenants t ON t.id=a.tenant_id
 WHERE s.token_hash=$1 AND s.expires_at>now() AND a.active AND (a.role='admin' OR t.suspension<>'blocked')
 AND (a.role<>'admin' OR (s.sso_sid IS NOT NULL AND $2::boolean AND EXISTS(SELECT 1 FROM admin_sso_bindings b WHERE b.account_id=a.id AND b.issuer=s.sso_issuer AND b.subject=s.sso_subject)) OR (s.sso_sid IS NULL AND NOT $2::boolean AND NOT EXISTS(SELECT 1 FROM admin_sso_bindings b WHERE b.account_id=a.id)))`,[digest(raw),ssoRequired()]);
 const a=rows[0];if(!a)throw new HttpError(401,'Silakan masuk');
 if(a.must_change_password&&(!a.temporary_password_expires_at||new Date(a.temporary_password_expires_at)<=new Date()))throw new HttpError(401,'Kata sandi sementara kedaluwarsa');
 if(a.must_change_password&&!allowPasswordChange)throw new HttpError(403,'Ganti kata sandi terlebih dahulu');
 if(!roles.includes(a.role))throw new HttpError(403,'Akses ditolak');return {...a,sessionHash:digest(raw)};
}
export async function logout(raw){if(typeof raw==='string'&&raw.length===43)await db().query('DELETE FROM sessions WHERE token_hash=$1',[digest(raw)]);}

export async function changePassword(raw,actor,current,password){
 if(actor.role==='admin'&&(ssoRequired()||actor.sso_sid))throw new HttpError(403,'Kelola kata sandi di MUMIX Identity');
 const invalid=()=>new HttpError(400,'Kata sandi saat ini salah atau kata sandi baru tidak valid');
 if(typeof current!=='string'||current.length>256||typeof password!=='string'||password.length<15||password.length>128)throw invalid();
 const account=(await db().query("SELECT password_hash,must_change_password FROM accounts WHERE id=$1 AND active",[actor.id])).rows[0];
 if(!account||account.must_change_password!==actor.must_change_password||await argon2.verify(account.password_hash,password)||(!account.must_change_password&&!await argon2.verify(account.password_hash,current)))throw invalid();
 const nextHash=await hashPassword(password),fresh=token();
 return tx(async c=>{
  if(actor.tenant_id){const tenant=await tenantLock(c,actor.tenant_id);if(tenant.suspension==='blocked')throw new HttpError(403,'Akses ditolak');}
  const locked=(await c.query("SELECT id FROM accounts WHERE id=$1 AND active AND password_hash=$2 AND must_change_password=$3 AND (NOT must_change_password OR temporary_password_expires_at>now()) FOR UPDATE",[actor.id,account.password_hash,account.must_change_password])).rows[0];
  if(!locked)throw invalid();
  const currentSession=(await c.query("SELECT token_hash FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>now() FOR UPDATE",[digest(raw),actor.id])).rows[0];
  if(!currentSession)throw new HttpError(401,'Silakan masuk');
  await c.query('UPDATE accounts SET password_hash=$2,must_change_password=false,temporary_password_expires_at=NULL WHERE id=$1',[actor.id,nextHash]);
  await c.query('DELETE FROM sessions WHERE account_id=$1',[actor.id]);
  await c.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[digest(fresh),actor.id]);
  await audit(c,actor.tenant_id,actor.id,actor.role+'_password_changed',actor.id);
  return fresh;
 });
}
// Retain the original admin-only entry point for existing callers.
export async function changeAdminPassword(raw,actor,current,password){
 if(actor.role!=='admin'||actor.tenant_id!==null)throw new HttpError(403,'Akses ditolak');
 return changePassword(raw,actor,current,password);
}
