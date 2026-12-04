import argon2 from 'argon2';
import {createHash,randomBytes} from 'node:crypto';
import {db,tx,HttpError,audit} from './db.mjs';
import {newSecret,sealSecret,openSecret,matchingCounter,newRecoveryCodes,recoveryDigest,compactEnrollmentUri,encodeBase32} from './totp-crypto.mjs';
const product='booking',issuer='Mumix Booking';
const master=()=>process.env.BOOKING_TOKEN_SECRET;
const digest=value=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('base64url');
const validToken=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
const denied=()=>new HttpError(401,'Verifikasi tidak valid atau kedaluwarsa');
export const challengeCookie='mumix_booking_totp_challenge';
// Caller owns the account row lock. No full session is issued here.
export async function startLoginChallenge(c,account,raw){
 const factor=(await c.query('SELECT active_secret FROM admin_totp WHERE account_id=$1',[account.id])).rows[0];
 if(!factor?.active_secret)return false;
 if(account.role!=='admin'||account.tenant_id!==null)throw denied();
 await c.query(`INSERT INTO admin_totp_challenges(account_id,token_hash,credential_hash,expires_at)
 VALUES($1,$2,$3,clock_timestamp()+interval '5 minutes')
 ON CONFLICT(account_id) DO UPDATE SET token_hash=excluded.token_hash,credential_hash=excluded.credential_hash,expires_at=excluded.expires_at,attempts=0`,[account.id,digest(raw),digest(account.password_hash)]);
 return true;
}
export async function cancelChallenge(raw){
 if(validToken(raw))await db().query('DELETE FROM admin_totp_challenges WHERE token_hash=$1',[digest(raw)]);
}
function consume(factor,code,accountId){
 const secret=openSecret(factor.active_secret,master(),product,accountId);
 const last=Number(factor.last_counter);
 const counter=matchingCounter(secret,code,Date.now(),last);
 if(counter!==null)return {counter,hashes:factor.recovery_hashes};
 const hash=recoveryDigest(code,master(),product,accountId);
 if(hash&&factor.recovery_hashes.includes(hash))return {counter:last,hashes:factor.recovery_hashes.filter(value=>value!==hash)};
 return null;
}
export async function verifyLoginChallenge(raw,code){
 if(!validToken(raw)||typeof code!=='string'||code.length>32)throw denied();
 const key=digest(raw);
 // Read identifier first, then serialize all operations on the account row.
 const candidate=(await db().query('SELECT account_id FROM admin_totp_challenges WHERE token_hash=$1',[key])).rows[0];
 if(!candidate)throw denied();
 const result=await tx(async c=>{
  const account=(await c.query('SELECT id,role,tenant_id,active,password_hash,must_change_password FROM accounts WHERE id=$1 FOR UPDATE',[candidate.account_id])).rows[0];
  const challenge=(await c.query('SELECT *,expires_at>clock_timestamp() AS fresh FROM admin_totp_challenges WHERE account_id=$1 AND token_hash=$2 FOR UPDATE',[candidate.account_id,key])).rows[0];
  if(!account?.active||account.role!=='admin'||account.tenant_id!==null||account.must_change_password||!challenge?.fresh||challenge.attempts>=5||challenge.credential_hash!==digest(account.password_hash))return null;
  const factor=(await c.query('SELECT * FROM admin_totp WHERE account_id=$1',[account.id])).rows[0];
  if(!factor?.active_secret)return null;
  const next=consume(factor,code,account.id);
  if(!next){
   await c.query('UPDATE admin_totp_challenges SET attempts=attempts+1 WHERE account_id=$1',[account.id]);
   await audit(c,null,account.id,'ADMIN_TOTP_FAILED',account.id);
   return null; // Commit failed-attempt accounting rather than rolling it back.
  }
  await c.query('UPDATE admin_totp SET last_counter=$2,recovery_hashes=$3 WHERE account_id=$1',[account.id,next.counter,next.hashes]);
  await c.query('DELETE FROM admin_totp_challenges WHERE account_id=$1',[account.id]);
  const full=token();
  await c.query("INSERT INTO sessions(token_hash,account_id,expires_at,totp_verified) VALUES($1,$2,clock_timestamp()+interval '8 hours',true)",[digest(full),account.id]);
  await audit(c,null,account.id,'ADMIN_TOTP_VERIFIED',account.id);
  return full;
 });
 if(!result)throw denied();
 return result;
}
export async function totpStatus(actor){
 if(actor.role!=='admin'||actor.tenant_id!==null)throw new HttpError(403,'Akses ditolak');
 const row=(await db().query('SELECT active_secret IS NOT NULL AS enabled FROM admin_totp WHERE account_id=$1',[actor.id])).rows[0];
 return {enabled:row?.enabled??false};
}
export async function configureTotp(actor,password,action,code,enrollmentId){
 if(actor.role!=='admin'||actor.tenant_id!==null||actor.must_change_password)throw new HttpError(403,'Akses ditolak');
 if(!['begin','enable','disable'].includes(action)||typeof password!=='string'||password.length<1||password.length>256)throw new HttpError(400,'Data tidak valid');
 const initial=(await db().query("SELECT password_hash FROM accounts WHERE id=$1 AND role='admin' AND active",[actor.id])).rows[0];
 if(!initial||!await argon2.verify(initial.password_hash,password))throw denied();
 return tx(async c=>{
  const account=(await c.query('SELECT * FROM accounts WHERE id=$1 FOR UPDATE',[actor.id])).rows[0];
  if(!account?.active||account.role!=='admin'||account.tenant_id!==null||account.must_change_password||account.password_hash!==initial.password_hash)throw denied();
  const activeSession=(await c.query('SELECT totp_verified FROM sessions WHERE account_id=$1 AND token_hash=$2 AND expires_at>clock_timestamp() FOR UPDATE',[actor.id,actor.sessionHash])).rows[0];
  if(!activeSession)throw denied();
  const factor=(await c.query('SELECT *,pending_expires_at>clock_timestamp() AS fresh FROM admin_totp WHERE account_id=$1',[actor.id])).rows[0];
  if(factor?.active_secret&&!activeSession.totp_verified)throw denied();
  if(action==='begin'){
   if(factor?.active_secret)throw new HttpError(409,'Verifikasi sudah aktif');
   const secret=newSecret(),sealed=sealSecret(secret,master(),product,actor.id),enrollment=token();
   await c.query(`INSERT INTO admin_totp(account_id,pending_secret,pending_expires_at,pending_session_hash,pending_id_hash)
    VALUES($1,$2,clock_timestamp()+interval '5 minutes',$3,$4)
    ON CONFLICT(account_id) DO UPDATE SET pending_secret=excluded.pending_secret,pending_expires_at=excluded.pending_expires_at,pending_session_hash=excluded.pending_session_hash,pending_id_hash=excluded.pending_id_hash`,[actor.id,sealed,actor.sessionHash,digest(enrollment)]);
   return {enabled:false,enrollmentId:enrollment,secret:encodeBase32(secret),uri:compactEnrollmentUri(secret,issuer,account.id)};
  }
  let recoveryCodes;
  if(action==='enable'){
   if(factor?.active_secret||!factor?.fresh||factor.pending_session_hash!==actor.sessionHash||!validToken(enrollmentId)||factor.pending_id_hash!==digest(enrollmentId))throw new HttpError(409,'Aktivasi kedaluwarsa. Mulai kembali.');
   const secret=openSecret(factor.pending_secret,master(),product,actor.id);
   const counter=matchingCounter(secret,code);
   if(counter===null)throw denied();
   recoveryCodes=newRecoveryCodes();
   const hashes=recoveryCodes.map(value=>recoveryDigest(value,master(),product,actor.id));
   await c.query('UPDATE admin_totp SET active_secret=pending_secret,last_counter=$2,recovery_hashes=$3,pending_secret=NULL,pending_expires_at=NULL,pending_session_hash=NULL,pending_id_hash=NULL WHERE account_id=$1',[actor.id,counter,hashes]);
  }else{
   if(!factor?.active_secret||!consume(factor,code,actor.id))throw denied();
   await c.query('DELETE FROM admin_totp WHERE account_id=$1',[actor.id]);
  }
  // Revoke every existing full session and challenge under the same account lock.
  await c.query('DELETE FROM sessions WHERE account_id=$1',[actor.id]);
  await c.query('DELETE FROM admin_totp_challenges WHERE account_id=$1',[actor.id]);
  await audit(c,null,actor.id,action==='enable'?'ADMIN_TOTP_ENABLED':'ADMIN_TOTP_DISABLED',actor.id);
  return {enabled:action==='enable',...(recoveryCodes?{recoveryCodes}:{})};
 });
}
