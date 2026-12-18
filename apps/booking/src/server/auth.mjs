import {createPasswordVerifier,digest,opaqueToken,ARGON2_COST,SESSION_COOKIE_OPTIONS,SESSION_SECONDS,PASSWORD_MIN,PASSWORD_MAX} from '../shared/platform-security.mjs';
import argon2 from 'argon2';
import {db,controlTx as tx,tenantLock,HttpError,audit} from './db.mjs';
export const sessionCookies={admin:'__Host-booking-admin-session',customer:'__Host-booking-customer-session'};
export const sessionRoles={admin:['admin'],customer:['owner','staff']};
export {digest,SESSION_SECONDS};
export const token=()=>opaqueToken('base64url');
export const hashPassword=v=>argon2.hash(v,{type:argon2.argon2id,...ARGON2_COST});
const passwordMatches=createPasswordVerifier(hashPassword,argon2.verify);
export function checkOrigin(req){const expected=process.env.APP_ORIGIN;if(!expected||req.headers.get('origin')!==new URL(expected).origin)throw new HttpError(403,'Permintaan ditolak');}
export function cookieOptions(){return {...SESSION_COOKIE_OPTIONS,maxAge:SESSION_SECONDS};}
export async function login(username,password,area='auto',oldByArea={}){
 if(typeof username!=='string'||typeof password!=='string'||username.length>150||password.length>256)throw new HttpError(400,'Data tidak valid');
 username=username.trim().toLowerCase();const key=digest(username);
 const throttle=await db().query(`INSERT INTO login_attempts(key,window_start,attempts) VALUES($1,now(),1)
 ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_attempts.window_start<now()-interval '15 minutes' THEN 1 ELSE login_attempts.attempts+1 END, window_start=CASE WHEN login_attempts.window_start<now()-interval '15 minutes' THEN now() ELSE login_attempts.window_start END RETURNING attempts`,[key]);
 if(throttle.rows[0].attempts>8)throw new HttpError(429,'Coba kembali nanti');
 const {rows}=await db().query('SELECT a.*,t.suspension FROM accounts a LEFT JOIN tenants t ON t.id=a.tenant_id WHERE username=$1',[username]);
 const a=rows[0];const valid=await passwordMatches(a?.password_hash??null,password);
 const invalid=()=>new HttpError(401,'Email, nama pengguna, atau kata sandi salah');
 if(!valid||!a?.active||(area!=='auto'&&(a.role==='admin')!==(area==='admin'))||a.password_setup_pending||a.suspension==='blocked'||(a.must_change_password&&(!a.temporary_password_expires_at||new Date(a.temporary_password_expires_at)<=new Date())))throw invalid();
 const raw=token();return tx(async c=>{if(a.tenant_id){const t=await tenantLock(c,a.tenant_id);if(t.suspension==='blocked')throw invalid();}const latest=(await c.query('SELECT id,username,role,tenant_id,active,password_hash,password_setup_pending,must_change_password,temporary_password_expires_at FROM accounts WHERE id=$1 FOR UPDATE',[a.id])).rows[0];if(!latest?.active||latest.password_setup_pending||latest.username!==username||latest.role!==a.role||latest.tenant_id!==a.tenant_id||latest.password_hash!==a.password_hash||(latest.must_change_password&&(!latest.temporary_password_expires_at||new Date(latest.temporary_password_expires_at)<=new Date())))throw invalid();const context=latest.role==='admin'?'admin':'customer';const previous=oldByArea[context];if(typeof previous==='string'&&/^[A-Za-z0-9_-]{43}$/.test(previous))await c.query("DELETE FROM sessions s USING accounts a WHERE s.account_id=a.id AND s.token_hash=$1 AND (a.role='admin')=$2",[digest(previous),context==='admin']);await c.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+($3::integer*interval '1 second'))",[digest(raw),a.id,SESSION_SECONDS]);return {raw,role:latest.role};});
}
export async function session(raw,roles,allowPasswordChange=false){
 if(typeof raw!=='string'||! /^[A-Za-z0-9_-]{43}$/.test(raw))throw new HttpError(401,'Silakan masuk');
 const {rows}=await db().query(`SELECT a.id,a.role,a.tenant_id,a.must_change_password,a.temporary_password_expires_at,t.suspension,t.publication,t.expires_at
 FROM sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN tenants t ON t.id=a.tenant_id
 WHERE s.token_hash=$1 AND s.expires_at>now() AND a.active AND NOT a.password_setup_pending AND (a.role='admin' OR t.suspension<>'blocked')`,[digest(raw)]);
 const a=rows[0];if(!a)throw new HttpError(401,'Silakan masuk');
 if(a.must_change_password&&(!a.temporary_password_expires_at||new Date(a.temporary_password_expires_at)<=new Date()))throw new HttpError(401,'Kata sandi sementara kedaluwarsa');
 if(a.must_change_password&&!allowPasswordChange)throw new HttpError(403,'Ganti kata sandi terlebih dahulu');
 if(!roles.includes(a.role))throw new HttpError(403,'Akses ditolak');return {...a,sessionHash:digest(raw)};
}
export async function logout(raw,area='customer'){
 if(typeof raw==='string'&&/^[A-Za-z0-9_-]{43}$/.test(raw))await db().query(
  "DELETE FROM sessions s USING accounts a WHERE s.account_id=a.id AND s.token_hash=$1 AND (a.role='admin')=$2",
  [digest(raw),area==='admin']);
}

export async function changePassword(raw,actor,current,password){
 const invalid=()=>new HttpError(400,'Kata sandi saat ini salah atau kata sandi baru tidak valid');
 if(typeof current!=='string'||current.length>256||typeof password!=='string'||password.length<PASSWORD_MIN||password.length>PASSWORD_MAX)throw invalid();
 const account=(await db().query("SELECT password_hash,must_change_password FROM accounts WHERE id=$1 AND active",[actor.id])).rows[0];
 if(!account||account.must_change_password!==actor.must_change_password||await argon2.verify(account.password_hash,password)||(!account.must_change_password&&!await argon2.verify(account.password_hash,current)))throw invalid();
 const nextHash=await hashPassword(password),fresh=actor.role==='owner'?null:token();
 const recovery=actor.role==='owner'?(await import('./recovery.mjs')).passwordRecovery:null;
 return tx(async c=>{
  if(actor.tenant_id){const tenant=await tenantLock(c,actor.tenant_id);if(tenant.suspension==='blocked')throw new HttpError(403,'Akses ditolak');}
  const locked=(await c.query("SELECT id FROM accounts WHERE id=$1 AND active AND password_hash=$2 AND must_change_password=$3 AND (NOT must_change_password OR temporary_password_expires_at>now()) FOR UPDATE",[actor.id,account.password_hash,account.must_change_password])).rows[0];
  if(!locked)throw invalid();
  const currentSession=(await c.query("SELECT token_hash FROM sessions WHERE token_hash=$1 AND account_id=$2 AND expires_at>now() FOR UPDATE",[digest(raw),actor.id])).rows[0];
  if(!currentSession)throw new HttpError(401,'Silakan masuk');
  await c.query(`UPDATE accounts SET password_hash=$2,must_change_password=false,temporary_password_expires_at=NULL,password_updated_at=CASE WHEN role='owner' THEN clock_timestamp() ELSE password_updated_at END WHERE id=$1`,[actor.id,nextHash]);
  await c.query('DELETE FROM sessions WHERE account_id=$1',[actor.id]);
  if(recovery)await recovery.revoke(c,actor.id);
  if(fresh)await c.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+($3::integer*interval '1 second'))",[digest(fresh),actor.id,SESSION_SECONDS]);
  await audit(c,actor.tenant_id,actor.id,actor.role+'_password_changed',actor.id);
  return fresh;
 });
}
// Retain the original admin-only entry point for existing callers.
export async function changeAdminPassword(raw,actor,current,password){
 if(actor.role!=='admin'||actor.tenant_id!==null)throw new HttpError(403,'Akses ditolak');
 return changePassword(raw,actor,current,password);
}
