import {db,type Tx} from "@/shared/db";
import {config} from "@/shared/config";
import {digest,opaque,passwordMatches,tokenPattern} from "./secrets";
import {passwordIdentity} from "./guards";
import {Fault} from "@/shared/errors";
import {platformEvent} from "@/modules/audit/service";
import {newSecret,sealSecret,openSecret,matchingCounter,newRecoveryCodes,recoveryDigest,compactEnrollmentUri,encodeBase32} from "./totp-crypto.mjs";
export const TOTP_CHALLENGE="__Host-cash-totp-challenge";
const product="cash",issuer="Mumix Cash";
const invalid=()=>new Fault(401,"Verifikasi tidak valid atau kedaluwarsa.");
const master=()=>config().RATE_KEY;
type Factor={active_secret:string|null;last_counter:bigint;recovery_hashes:string[];pending_secret:string|null;pending_session_hash:string|null;pending_id_hash:string|null;fresh:boolean|null};
type SettingsResult={enabled:boolean;secret?:string;uri?:string;enrollmentId?:string;recoveryCodes?:string[]};
export async function startLoginChallenge(tx:Tx,id:string,passwordHash:string){
 const [factor]=await tx.$queryRaw<{active_secret:string|null}[]>`SELECT active_secret FROM admin_totp WHERE account_id=${id}::uuid`;
 if(!factor?.active_secret)return null;
 const raw=opaque();
 await tx.$executeRaw`INSERT INTO admin_totp_challenges(account_id,token_hash,credential_hash,expires_at)
 VALUES(${id}::uuid,${digest(raw)},${digest(passwordHash)},clock_timestamp()+interval '5 minutes')
 ON CONFLICT(account_id) DO UPDATE SET token_hash=excluded.token_hash,credential_hash=excluded.credential_hash,expires_at=excluded.expires_at,attempts=0`;
 return raw;
}
export async function cancelChallenge(raw?:string){
 if(raw&&tokenPattern.test(raw))await db("control").$executeRaw`DELETE FROM admin_totp_challenges WHERE token_hash=${digest(raw)}`;
}
function consume(factor:Factor,code:string,id:string){
 if(!factor.active_secret)return null;
 const secret=openSecret(factor.active_secret,master(),product,id);
 const last=Number(factor.last_counter),counter=matchingCounter(secret,code,Date.now(),last);
 if(counter!==null)return {counter,hashes:factor.recovery_hashes};
 const hashed=recoveryDigest(code,master(),product,id);
 return hashed&&factor.recovery_hashes.includes(hashed)?{counter:last,hashes:factor.recovery_hashes.filter(h=>h!==hashed)}:null;
}
export async function verifyLoginChallenge(raw:string|undefined,code:string,requestId:string){
 if(!raw||!tokenPattern.test(raw)||typeof code!=="string"||code.length>32)throw invalid();
 const hash=digest(raw);
 const [candidate]=await db("control").$queryRaw<{account_id:string}[]>`SELECT account_id FROM admin_totp_challenges WHERE token_hash=${hash}`;
 if(!candidate)throw invalid();
 const result=await db("control").$transaction(async tx=>{
  const [account]=await tx.$queryRaw<{id:string;password_hash:string|null;role:string;status:string;must_change_password:boolean}[]>`SELECT id,password_hash,role::text,status::text,must_change_password FROM accounts WHERE id=${candidate.account_id}::uuid FOR UPDATE`;
  const [challenge]=await tx.$queryRaw<{credential_hash:string;attempts:number;fresh:boolean}[]>`SELECT credential_hash,attempts,expires_at>clock_timestamp() AS fresh FROM admin_totp_challenges WHERE account_id=${candidate.account_id}::uuid AND token_hash=${hash} FOR UPDATE`;
  if(!account?.password_hash||account.status!=="ACTIVE"||account.role!=="ADMIN"||account.must_change_password||!challenge?.fresh||challenge.attempts>=5||challenge.credential_hash!==digest(account.password_hash))return null;
  const [factor]=await tx.$queryRaw<Factor[]>`SELECT * FROM admin_totp WHERE account_id=${account.id}::uuid`;
  if(!factor?.active_secret)return null;
  const next=consume(factor,code,account.id);
  if(!next){
   await tx.$executeRaw`UPDATE admin_totp_challenges SET attempts=attempts+1 WHERE account_id=${account.id}::uuid`;
   await platformEvent(tx,account.id,"ADMIN_TOTP_FAILED",account.id,requestId);
   return null;
  }
  await tx.$executeRaw`UPDATE admin_totp SET last_counter=${BigInt(next.counter)},recovery_hashes=ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(next.hashes)}::jsonb)) WHERE account_id=${account.id}::uuid`;
  await tx.$executeRaw`DELETE FROM admin_totp_challenges WHERE account_id=${account.id}::uuid`;
  const full=opaque();
  await tx.$executeRaw`INSERT INTO sessions(token_hash,user_id,expires_at,totp_verified) VALUES(${digest(full)},${account.id}::uuid,clock_timestamp()+interval '12 hours',true)`;
  await platformEvent(tx,account.id,"ADMIN_TOTP_VERIFIED",account.id,requestId);
  return full;
 });
 if(!result)throw invalid();
 return result;
}
export async function totpStatus(raw?:string){
 return db("control").$transaction(async tx=>{
  const actor=await passwordIdentity(tx,raw);
  if(!actor||actor.role!=="ADMIN"||actor.tenant_id!==null||actor.must_change_password)throw invalid();
  const [row]=await tx.$queryRaw<{enabled:boolean}[]>`SELECT active_secret IS NOT NULL AS enabled FROM admin_totp WHERE account_id=${actor.user_id}::uuid`;
  return {enabled:row?.enabled??false,keyConfigured:true};
 });
}
export async function configureTotp(raw:string|undefined,password:string,action:string,code:string,enrollmentId:string,requestId:string):Promise<SettingsResult>{
 if(!raw||!tokenPattern.test(raw)||!["begin","enable","disable"].includes(action)||typeof password!=="string"||password.length<1||password.length>128)throw invalid();
 const initial=await db("control").$transaction(async tx=>{
  const actor=await passwordIdentity(tx,raw);
  if(!actor||actor.role!=="ADMIN"||actor.tenant_id!==null||actor.must_change_password)throw invalid();
  const row=await tx.account.findUnique({where:{id:actor.user_id},select:{password_hash:true}});
  if(!row?.password_hash)throw invalid();
  return {id:actor.user_id,passwordHash:row.password_hash};
 });
 if(!await passwordMatches(initial.passwordHash,password))throw invalid();
 return db("control").$transaction(async tx=>{
  const [locked]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM accounts WHERE id=${initial.id}::uuid AND status='ACTIVE' AND role='ADMIN' AND NOT must_change_password AND password_hash=${initial.passwordHash} FOR UPDATE`;
  const actor=await passwordIdentity(tx,raw);
  if(!locked||actor?.user_id!==initial.id||actor.role!=="ADMIN"||actor.must_change_password)throw invalid();
  const sessionHash=digest(raw),id=initial.id;
  const [activeSession]=await tx.$queryRaw<{totp_verified:boolean}[]>`SELECT totp_verified FROM sessions WHERE token_hash=${sessionHash} AND user_id=${id}::uuid AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE`;
  if(!activeSession)throw invalid();
  const [factor]=await tx.$queryRaw<Factor[]>`SELECT *,pending_expires_at>clock_timestamp() AS fresh FROM admin_totp WHERE account_id=${id}::uuid`;
  if(factor?.active_secret&&!activeSession.totp_verified)throw invalid();
  if(action==="begin"){
   if(factor?.active_secret)throw invalid();
   const secret=newSecret(),sealed=sealSecret(secret,master(),product,id),enrollment=opaque();
   await tx.$executeRaw`INSERT INTO admin_totp(account_id,pending_secret,pending_expires_at,pending_session_hash,pending_id_hash)
    VALUES(${id}::uuid,${sealed},clock_timestamp()+interval '5 minutes',${sessionHash},${digest(enrollment)})
    ON CONFLICT(account_id) DO UPDATE SET pending_secret=excluded.pending_secret,pending_expires_at=excluded.pending_expires_at,pending_session_hash=excluded.pending_session_hash,pending_id_hash=excluded.pending_id_hash`;
   return {enabled:false,enrollmentId:enrollment,secret:encodeBase32(secret),uri:compactEnrollmentUri(secret,issuer,id)};
  }
  let recoveryCodes:string[]|undefined;
  if(action==="enable"){
   if(factor?.active_secret||!factor?.fresh||!factor.pending_secret||factor.pending_session_hash!==sessionHash||!tokenPattern.test(enrollmentId)||factor.pending_id_hash!==digest(enrollmentId))throw invalid();
   const counter=matchingCounter(openSecret(factor.pending_secret,master(),product,id),code);
   if(counter===null)throw invalid();
   recoveryCodes=newRecoveryCodes();
   const hashes=recoveryCodes.map(value=>recoveryDigest(value,master(),product,id));
   await tx.$executeRaw`UPDATE admin_totp SET active_secret=pending_secret,last_counter=${BigInt(counter)},recovery_hashes=ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(hashes)}::jsonb)),pending_secret=NULL,pending_expires_at=NULL,pending_session_hash=NULL,pending_id_hash=NULL WHERE account_id=${id}::uuid`;
  }else{
   if(!factor?.active_secret||!consume(factor,code,id))throw invalid();
   await tx.$executeRaw`DELETE FROM admin_totp WHERE account_id=${id}::uuid`;
  }
  await tx.session.updateMany({where:{user_id:id,revoked_at:null},data:{revoked_at:new Date()}});
  await tx.$executeRaw`DELETE FROM admin_totp_challenges WHERE account_id=${id}::uuid`;
  await platformEvent(tx,id,action==="enable"?"ADMIN_TOTP_ENABLED":"ADMIN_TOTP_DISABLED",id,requestId);
  return {enabled:action==="enable",...(recoveryCodes?{recoveryCodes}:{})};
 });
}
