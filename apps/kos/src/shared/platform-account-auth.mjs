// Synced from packages/shared-platform. Run packages/shared-platform/sync.py.
// Canonical account lifecycle for independent new products. No cross-product session or database.
import {ARGON2_COST,SESSION_SECONDS,SESSION_COOKIE_OPTIONS,PASSWORD_MIN,PASSWORD_MAX,createPasswordVerifier,digest,opaqueToken,tokenPattern} from './platform-security.mjs';
import {HttpError} from './platform-tenant-db.mjs';
export function createAccountAuth({product,db,tx,principal,argon2}){
 const hashPassword=password=>argon2.hash(password,{type:argon2.argon2id,...ARGON2_COST});
 const passwordMatches=createPasswordVerifier(hashPassword,argon2.verify);
 const invalid=()=>new HttpError(401,'Kredensial tidak valid atau akses tidak tersedia.');
 const denied=()=>new HttpError(403,'Akses ditolak.');
 const sessionCookies=Object.freeze({admin:'__Host-'+product+'-admin-session',customer:'__Host-'+product+'-customer-session'});
 const cookieOptions=()=>({...SESSION_COOKIE_OPTIONS,maxAge:SESSION_SECONDS});
 const area=role=>role==='ADMIN'?'admin':'customer';
 const email=value=>{
  if(typeof value!=='string')throw invalid();
  const v=value.trim().toLowerCase();
  if(v.length>120||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))throw invalid();
  return v;
 };
 const validPassword=v=>typeof v==='string'&&v.length>=PASSWORD_MIN&&v.length<=PASSWORD_MAX;
 async function rateLimit(key,maximum){
  const row=(await db('control').query(`INSERT INTO rate_windows(key,expires_at,hits)
   VALUES($1,clock_timestamp()+interval '15 minutes',1)
   ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN rate_windows.expires_at<=clock_timestamp() THEN 1 ELSE least(rate_windows.hits+1,1000000) END,
   expires_at=CASE WHEN rate_windows.expires_at<=clock_timestamp() THEN excluded.expires_at ELSE rate_windows.expires_at END RETURNING hits`,[digest(product+':auth:'+key)])).rows[0];
  if(!row||row.hits>maximum)throw new HttpError(429,'Coba kembali nanti.');
  await db('control').query('DELETE FROM rate_windows WHERE key IN (SELECT key FROM rate_windows WHERE expires_at<=clock_timestamp() LIMIT 100)');
 }
 async function issue(c,id){
  const token=opaqueToken('hex');
  await c.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,clock_timestamp()+($3::integer*interval '1 second'))",[digest(token),id,SESSION_SECONDS]);
  return token;
 }
 async function lockAccount(c,candidate){
  if(candidate.tenant_id){
   const o=(await c.query('SELECT enabled FROM outlets WHERE id=$1 FOR UPDATE',[candidate.tenant_id])).rows[0];
   if(!o?.enabled)throw invalid();
  }
  const a=(await c.query('SELECT * FROM accounts WHERE id=$1 FOR UPDATE',[candidate.id])).rows[0];
  if(!a?.active||a.tenant_id!==candidate.tenant_id||a.role!==candidate.role||a.password_hash!==candidate.password_hash||a.username!==candidate.username||a.password_setup_pending)throw invalid();
  return a;
 }
 async function login({username,password,ip='untrusted',oldByArea={}}){
  const identity=email(username);
  if(typeof password!=='string'||password.length>PASSWORD_MAX)throw invalid();
  await rateLimit('ip:'+ip,ip==='untrusted'?300:50);
  await rateLimit('account:'+identity,10);
  const candidate=(await db('control').query('SELECT id,tenant_id,role,username,password_hash FROM accounts WHERE username=$1',[identity])).rows[0];
  if(!await passwordMatches(candidate?.password_hash??null,password)||!candidate)throw invalid();
  return tx('control',async c=>{
   const a=await lockAccount(c,candidate),context=area(a.role);
   if(a.must_change_password&&(!a.temporary_password_expires_at||+new Date(a.temporary_password_expires_at)<=Date.now()))throw invalid();
   const old=oldByArea[context];
   if(typeof old==='string'&&tokenPattern.test(old))await c.query("DELETE FROM sessions s USING accounts a WHERE s.account_id=a.id AND s.token_hash=$1 AND (a.role='ADMIN')=$2",[digest(old),context==='admin']);
   await c.query('DELETE FROM sessions WHERE account_id=$1 AND expires_at<=clock_timestamp()',[a.id]);
   const token=await issue(c,a.id),actor=await principal(c,token);
   if(!actor)throw invalid();
   return {token,actor,area:context};
  });
 }
 async function identity(token,context){
  return tx('control',async c=>{
   const actor=await principal(c,token);
   return actor&&area(actor.role)===context?actor:null;
  });
 }
 async function logout(token,context){
  if(!['admin','customer'].includes(context))throw denied();
  if(typeof token==='string'&&tokenPattern.test(token))await db('control').query("DELETE FROM sessions s USING accounts a WHERE s.account_id=a.id AND s.token_hash=$1 AND (a.role='ADMIN')=$2",[digest(token),context==='admin']);
 }
 async function changePassword(token,current,password,context){
  if(!validPassword(password)||typeof current!=='string'||current.length>PASSWORD_MAX)throw new HttpError(400,'Kata sandi tidak valid.');
  const actor=await identity(token,context);
  if(!actor)throw denied();
  await rateLimit('password-change:'+actor.account_id,10);
  const candidate=(await db('control').query('SELECT * FROM accounts WHERE id=$1',[actor.account_id])).rows[0];
  if(!candidate||password===candidate.username||candidate.must_change_password!==actor.must_change_password)throw invalid();
  if(actor.must_change_password){if(await passwordMatches(candidate.password_hash,password))throw invalid();}
  else if(current===password||!await passwordMatches(candidate.password_hash,current))throw invalid();
  const next=await hashPassword(password);
  return tx('control',async c=>{
   const a=await lockAccount(c,candidate),latest=await principal(c,token);
   if(!latest||latest.account_id!==actor.account_id||latest.role!==actor.role||latest.must_change_password!==actor.must_change_password||a.must_change_password!==actor.must_change_password)throw invalid();
   await c.query("UPDATE accounts SET password_hash=$2,must_change_password=false,password_updated_at=clock_timestamp() WHERE id=$1",[a.id,next]);
   await c.query('DELETE FROM sessions WHERE account_id=$1',[a.id]);
   const revoked=await c.query("UPDATE customer_password_tokens SET revoked_at=clock_timestamp() WHERE account_id=$1 AND purpose IN ('setup','reset') AND consumed_at IS NULL AND revoked_at IS NULL RETURNING id",[a.id]);
   if(revoked.rowCount)await c.query("UPDATE customer_password_outbox SET status='expired',payload=NULL,lease_until=NULL,claim_id=NULL,updated_at=clock_timestamp() WHERE id=ANY($1::uuid[]) AND status IN ('queued','processing')",[revoked.rows.map(r=>r.id)]);
   await c.query("INSERT INTO platform_audit(actor_id,action,resource_id) VALUES($1,'PASSWORD_CHANGED',$1)",[a.id]);
   return a.role==='OWNER'?null:issue(c,a.id);
  });
 }
 return {sessionCookies,cookieOptions,hashPassword,passwordMatches,login,identity,logout,changePassword};
}
