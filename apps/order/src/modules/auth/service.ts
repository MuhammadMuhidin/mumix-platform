import {z} from "zod";
import {db,type Tx} from "@/shared/db";
import {digest,opaque,passwordMatches,hashPassword,tokenPattern} from "./secrets";
import {principal,AccessDenied} from "./guards";
import {startLoginChallenge} from "./admin-totp";
export const usernameSchema=z.string().trim().toLowerCase().min(3).max(120).regex(/^[a-z0-9][a-z0-9._@-]+$/);
export const passwordSchema=z.string().min(15).max(128);
const invalid=()=>new Error("Kredensial tidak valid atau akses tidak tersedia.");
export async function rateLimit(key:string,max:number){
 const hashed=digest("order-login:"+key);
 const [row]=await db("control").$queryRaw<{hits:number}[]>`INSERT INTO rate_windows(key,expires_at,hits)
 VALUES(${hashed},clock_timestamp()+interval '15 minutes',1)
 ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN rate_windows.expires_at<=clock_timestamp() THEN 1 ELSE least(rate_windows.hits+1,1000000) END,
 expires_at=CASE WHEN rate_windows.expires_at<=clock_timestamp() THEN excluded.expires_at ELSE rate_windows.expires_at END RETURNING hits`;
 if(!row||row.hits>max)throw invalid();
 await db("control").$queryRaw`SELECT prune_order_security_state()`;
}
async function issue(tx:Tx,id:string,verified=false){
 const token=opaque();
 await tx.$executeRaw`INSERT INTO sessions(token_hash,account_id,expires_at,totp_verified) VALUES(${digest(token)},${id}::uuid,clock_timestamp()+interval '12 hours',${verified})`;
 return token;
}
export async function login(input:{username:string;password:string;ip:string;old?:string}){
 const username=usernameSchema.parse(input.username);
 if(input.password.length>128)throw invalid();
 await rateLimit("ip:"+input.ip,input.ip==="untrusted"?300:50);
 await rateLimit("account:"+username,10);
 const account=await db("control").account.findUnique({where:{username},select:{id:true,password_hash:true}});
 if(!(await passwordMatches(account?.password_hash??null,input.password))||!account)throw invalid();
 return db("control").$transaction(async tx=>{
  const [row]=await tx.$queryRaw<{id:string;role:string}[]>`SELECT a.id,a.role::text FROM accounts a LEFT JOIN outlets o ON o.id=a.tenant_id
  WHERE a.id=${account.id}::uuid AND a.active AND a.password_hash=${account.password_hash}
  AND (NOT a.must_change_password OR a.temporary_password_expires_at>clock_timestamp())
  AND (a.role='ADMIN' OR (o.enabled AND (a.role='OWNER' OR o.subscription_end>clock_timestamp()))) FOR UPDATE OF a`;
  if(!row)throw invalid();
  if(input.old&&tokenPattern.test(input.old))await tx.session.deleteMany({where:{token_hash:digest(input.old)}});
  await tx.$executeRaw`DELETE FROM sessions WHERE account_id=${row.id}::uuid AND expires_at<=clock_timestamp()`;
  if(row.role==="ADMIN"){
   const challenge=await startLoginChallenge(tx,row.id,account.password_hash);
   if(challenge)return {challenge,token:null,actor:null};
  }
  const token=await issue(tx,row.id);
  const actor=await principal(tx,token);
  if(!actor)throw invalid();
  return {token,actor,challenge:null};
 });
}
export async function logout(token?:string){
 if(token&&tokenPattern.test(token))await db("control").session.deleteMany({where:{token_hash:digest(token)}});
}
export async function changePassword(token:string|undefined,current:string,password:string){
 passwordSchema.parse(password);
 if(current.length>128)throw invalid();
 const actor=await db("control").$transaction(tx=>principal(tx,token));
 if(!actor)throw new AccessDenied();
 await rateLimit("password-change:"+actor.account_id,10);
 const account=await db("control").account.findUnique({where:{id:actor.account_id}});
 if(!account||password===account.username||account.must_change_password!==actor.must_change_password)throw invalid();
 // A restricted, authenticated first-login session already proves knowledge of the temporary password.
 // Normal password changes still require the current password; never trust a client-supplied mode.
 if(actor.must_change_password){
  if(await passwordMatches(account.password_hash,password))throw invalid();
 }else if(password===current||!(await passwordMatches(account.password_hash,current)))throw invalid();
 const nextHash=await hashPassword(password);
 return db("control").$transaction(async tx=>{
  const [locked]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM accounts WHERE id=${actor.account_id}::uuid AND active AND password_hash=${account.password_hash} FOR UPDATE`;
  const currentActor=await principal(tx,token);
  if(!locked||currentActor?.account_id!==actor.account_id||currentActor.must_change_password!==actor.must_change_password)throw invalid();
  const [oldSession]=token?await tx.$queryRaw<{totp_verified:boolean}[]>`SELECT totp_verified FROM sessions WHERE token_hash=${digest(token)} AND account_id=${actor.account_id}::uuid AND expires_at>clock_timestamp() FOR UPDATE`:[];
  if(!oldSession)throw invalid();
  await tx.account.update({where:{id:actor.account_id},data:{password_hash:nextHash,must_change_password:false}});
  await tx.session.deleteMany({where:{account_id:actor.account_id}});
  await tx.platformAudit.create({data:{actor_id:actor.account_id,action:"PASSWORD_CHANGED",resource_id:actor.account_id}});
  return issue(tx,actor.account_id,oldSession.totp_verified);
 });
}
