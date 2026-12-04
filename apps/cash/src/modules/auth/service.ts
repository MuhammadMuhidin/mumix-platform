import { db, type Tx } from "@/shared/db";
import { Fault, unauthenticated, denied } from "@/shared/errors";
import { platformEvent } from "@/modules/audit/service";
import { limit } from "@/shared/rate-limit";
import {
  digest,
  hashPassword,
  opaque,
  passwordMatches,
  tokenPattern,
} from "./secrets";
import { authenticate, passwordIdentity } from "./guards";
import {startLoginChallenge} from "./admin-totp";
const invalid = () =>
  new Fault(401, "Kredensial tidak valid atau sudah kedaluwarsa.");
async function issue(tx: Tx, id: string, deadline?: Date, verified=false) {
  const token = opaque();
  await tx.$executeRaw`INSERT INTO sessions(token_hash,user_id,expires_at,totp_verified) VALUES(${digest(token)},${id}::uuid,COALESCE(${deadline ?? null}::timestamptz,clock_timestamp()+interval '12 hours'),${verified})`;
  return token;
}
export async function login(
  email: string,
  password: string,
  ip: string,
  old?: string,
) {
  await limit("control", "login-ip", ip, 50, 900);
  await limit("control", "login-account", email, 10, 900);
  const account = await db("control").account.findUnique({
    where: { email },
    select: { id: true, password_hash: true },
  });
  if (
    !(await passwordMatches(account?.password_hash ?? null, password)) ||
    !account?.password_hash
  )
    throw invalid();
  return db("control").$transaction(async (tx) => {
    const [a] = await tx.$queryRaw<
      { role: "ADMIN" | "CUSTOMER"; must_change_password:boolean }[]
    >`SELECT role::text,must_change_password FROM accounts WHERE id=${account.id}::uuid AND status='ACTIVE' AND password_hash=${account.password_hash} AND (NOT must_change_password OR temporary_password_expires_at>clock_timestamp()) FOR UPDATE`;
    if (!a) throw invalid();
    if (old && tokenPattern.test(old))
      await tx.session.updateMany({
        where: {
          token_hash: digest(old),
          user_id: account.id,
          revoked_at: null,
        },
        data: { revoked_at: new Date() },
      });
    if(a.role==='ADMIN'&&account.password_hash){
      const challenge=await startLoginChallenge(tx,account.id,account.password_hash);
      if(challenge)return {role:a.role,token:'',mustChangePassword:false,challenge};
    }
    return { role: a.role, token: await issue(tx, account.id), mustChangePassword:a.must_change_password,challenge:null };
  });
}
export async function grantCredential(tx: Tx, id: string) {
  const token = opaque();
  await tx.account.update({ where: { id }, data: { password_hash: await hashPassword(token), must_change_password:true, temporary_password_expires_at:new Date(Date.now()+86400000) } });
  await tx.session.updateMany({
    where: { user_id: id, revoked_at: null },
    data: { revoked_at: new Date() },
  });
  await tx.credential.deleteMany({where:{user_id:id}});
  return token;
}
async function changeOwnPassword(token: string | undefined, current: string, password: string, requestId: string, role: "ADMIN"|"CUSTOMER") {
  const actor = await db("control").$transaction(tx => passwordIdentity(tx, token));
  if (actor.role !== role || (role === "ADMIN" ? actor.tenant_id !== null : !actor.tenant_id)) throw denied();
  await limit("control", "self-password-change", actor.user_id, 10, 900);
  const invalidChange = () => new Fault(400, "Kata sandi saat ini salah atau kata sandi baru tidak valid.");
  if (current.length > 256 || (!actor.must_change_password && current.length < 1) || password.length < 15 || password.length > 128 || current === password) throw invalidChange();
  const account = await db("control").account.findUnique({where:{id:actor.user_id},select:{password_hash:true}});
  if (!account?.password_hash || await passwordMatches(account.password_hash,password) || (!actor.must_change_password && !await passwordMatches(account.password_hash,current))) throw invalidChange();
  const nextHash = await hashPassword(password);
  return db("control").$transaction(async tx => {
    const [locked] = await tx.$queryRaw<{id:string}[]>`SELECT id FROM accounts WHERE id=${actor.user_id}::uuid AND role::text=${role} AND status='ACTIVE' AND password_hash=${account.password_hash} FOR UPDATE`;
    const freshActor = await passwordIdentity(tx,token);
    if (!locked || freshActor.user_id !== actor.user_id || freshActor.role !== role || freshActor.tenant_id !== actor.tenant_id || freshActor.must_change_password !== actor.must_change_password) throw invalidChange();
    const [oldSession]=token?await tx.$queryRaw<{totp_verified:boolean}[]>`SELECT totp_verified FROM sessions WHERE token_hash=${digest(token)} AND user_id=${actor.user_id}::uuid AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE`:[];
    if(!oldSession)throw unauthenticated();
    await tx.account.update({where:{id:actor.user_id},data:{password_hash:nextHash,must_change_password:false,temporary_password_expires_at:null}});
    await tx.credential.deleteMany({where:{user_id:actor.user_id}});
    await tx.session.updateMany({where:{user_id:actor.user_id,revoked_at:null},data:{revoked_at:new Date()}});
    await platformEvent(tx,actor.user_id,role+"_PASSWORD_CHANGED",actor.user_id,requestId);
    return issue(tx,actor.user_id,undefined,oldSession.totp_verified);
  });
}

export function changeAdminPassword(token:string|undefined,current:string,password:string,requestId:string){
 return changeOwnPassword(token,current,password,requestId,"ADMIN");
}
export function changeCustomerPassword(token:string|undefined,current:string,password:string,requestId:string){
 return changeOwnPassword(token,current,password,requestId,"CUSTOMER");
}

export async function sessionChange(
  token: string | undefined,
  rotate: boolean,
) {
  return db("control").$transaction(async (tx) => {
    if (!token || !tokenPattern.test(token)) throw unauthenticated();
    const candidate=await tx.session.findUnique({where:{token_hash:digest(token)},select:{user_id:true}});
    if(!candidate)throw unauthenticated();
    // Acquire the account lock BEFORE password_principal takes a shared lock and touches the session.
    await tx.$queryRaw`SELECT id FROM accounts WHERE id=${candidate.user_id}::uuid FOR UPDATE`;
    const a=await (rotate ? authenticate(tx, token) : passwordIdentity(tx, token));
    if(a.user_id!==candidate.user_id)throw unauthenticated();
    const old = await tx.session.findUnique({where:{token_hash:digest(token)},select:{expires_at:true,totp_verified:true}});
    if (!old || !(await tx.session.updateMany({where:{token_hash:digest(token),revoked_at:null},data:{revoked_at:new Date()}})).count) throw unauthenticated();
    return rotate ? await issue(tx, a.user_id, old.expires_at,old.totp_verified) : null;
  });
}
