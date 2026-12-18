import { db, type Tx } from "@/shared/db";
import { Fault, unauthenticated, denied } from "@/shared/errors";
import { platformEvent } from "@/modules/audit/service";
import { limit } from "@/shared/rate-limit";
import {
  digest,
  hashPassword,
  opaque,
  passwordMatches,
  tokenPattern, SESSION_SECONDS, PASSWORD_MIN, PASSWORD_MAX,
} from "./secrets";
import { authenticate, passwordIdentity } from "./guards";
import { recovery } from "./customer-recovery";
const invalid = () =>
  new Fault(401, "Kredensial tidak valid atau sudah kedaluwarsa.");
async function issue(tx: Tx, id: string, deadline?: Date) {
  const token = opaque();
  await tx.$executeRaw`INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(${digest(token)},${id}::uuid,COALESCE(${deadline ?? null}::timestamptz,clock_timestamp()+(${SESSION_SECONDS}::integer*interval '1 second')))`;
  return token;
}
export async function login(
  email: string,
  password: string,
  ip: string,
  area: "admin" | "customer" | "auto" = "auto",
  old?: string | Partial<Record<"admin"|"customer",string>>,
) {
  await limit("control", "login-ip", ip, 50, 900);
  await limit("control", "login-account", email, 10, 900);
  const account = await db("control").account.findUnique({
    where: { email },
    select: { id: true, password_hash: true },
  });
  if (
    !(await passwordMatches(account?.password_hash ?? null, password)) ||
    !account
  )
    throw invalid();
  return db("control").$transaction(async (tx) => {
    const [a] = await tx.$queryRaw<
      { role: "ADMIN" | "CUSTOMER"; must_change_password:boolean }[]
    >`SELECT role::text,must_change_password FROM accounts WHERE id=${account.id}::uuid AND email=${email} AND status='ACTIVE' AND password_hash=${account.password_hash} AND (NOT must_change_password OR temporary_password_expires_at>clock_timestamp()) FOR SHARE`;
    if (!a) throw invalid();
    const actualArea=a.role==="ADMIN"?"admin":"customer";
    if(area!=="auto"&&area!==actualArea)throw invalid();
    const previous=typeof old==="string"?old:old?.[actualArea];
    if (previous && tokenPattern.test(previous))
      await tx.session.updateMany({
        where: {
          token_hash: digest(previous),
          user_id: account.id,
          revoked_at: null,
        },
        data: { revoked_at: new Date() },
      });
    return { role: a.role, token: await issue(tx, account.id), mustChangePassword:a.must_change_password };
  });
}
async function changeOwnPassword(token: string | undefined, current: string, password: string, requestId: string, role: "ADMIN"|"CUSTOMER") {
  const actor = await db("control").$transaction(tx => passwordIdentity(tx, token));
  if (actor.role !== role || (role === "ADMIN" ? actor.tenant_id !== null : !actor.tenant_id)) throw denied();
  await limit("control", "self-password-change", actor.user_id, 10, 900);
  const invalidChange = () => new Fault(400, "Kata sandi saat ini salah atau kata sandi baru tidak valid.");
  if (current.length > 256 || (!actor.must_change_password && current.length < 1) || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX || current === password) throw invalidChange();
  const account = await db("control").account.findUnique({where:{id:actor.user_id},select:{password_hash:true}});
  if (!account?.password_hash || await passwordMatches(account.password_hash,password) || (!actor.must_change_password && !await passwordMatches(account.password_hash,current))) throw invalidChange();
  const nextHash = await hashPassword(password);
  return db("control").$transaction(async tx => {
    const [locked] = await tx.$queryRaw<{id:string}[]>`SELECT id FROM accounts WHERE id=${actor.user_id}::uuid AND role::text=${role} AND status='ACTIVE' AND password_hash=${account.password_hash} FOR UPDATE`;
    const freshActor = await passwordIdentity(tx,token);
    if (!locked || freshActor.user_id !== actor.user_id || freshActor.role !== role || freshActor.tenant_id !== actor.tenant_id || freshActor.must_change_password !== actor.must_change_password) throw invalidChange();
    await tx.account.update({where:{id:actor.user_id},data:{password_hash:nextHash,must_change_password:false,temporary_password_expires_at:null,...(role==="CUSTOMER"?{password_updated_at:new Date()}:{})}});
    await tx.credential.deleteMany({where:{user_id:actor.user_id}});
    if (role === 'CUSTOMER') await recovery.revoke(tx, actor.user_id);
    await tx.session.updateMany({where:{user_id:actor.user_id,revoked_at:null},data:{revoked_at:new Date()}});
    await platformEvent(tx,actor.user_id,role+"_PASSWORD_CHANGED",actor.user_id,requestId);
    return role === "ADMIN" ? issue(tx,actor.user_id) : null;
  });
}

export async function changeAdminPassword(token:string|undefined,current:string,password:string,requestId:string){
 const fresh = await changeOwnPassword(token,current,password,requestId,"ADMIN");
 if (!fresh) throw unauthenticated();
 return fresh;
}
export function changeCustomerPassword(token:string|undefined,current:string,password:string,requestId:string){
 return changeOwnPassword(token,current,password,requestId,"CUSTOMER");
}

async function replaceSession(
  token: string | undefined,
  rotate: boolean,
  area: "admin" | "customer",
) {
  return db("control").$transaction(async (tx) => {
    const a = await (rotate ? authenticate(tx, token) : passwordIdentity(tx, token));
    if (!token || a.role !== (area === "admin" ? "ADMIN" : "CUSTOMER")) throw unauthenticated();
    // Serialize rotation with password changes and revalidate after acquiring the account lock.
    await tx.$queryRaw`SELECT id FROM accounts WHERE id=${a.user_id}::uuid FOR UPDATE`;
    await (rotate ? authenticate(tx, token) : passwordIdentity(tx, token));
    const old = await tx.session.findUnique({where:{token_hash:digest(token)},select:{expires_at:true}});
    if (!old || !(await tx.session.updateMany({where:{token_hash:digest(token),revoked_at:null},data:{revoked_at:new Date()}})).count) throw unauthenticated();
    return rotate ? {token:await issue(tx, a.user_id, old.expires_at),expiresAt:old.expires_at} : null;
  });
}

// The HTTP adapter needs the existing absolute deadline, not a new cookie lifetime.
export function rotateSession(token: string | undefined, area: "admin" | "customer") {
  return replaceSession(token, true, area);
}
export async function sessionChange(token: string | undefined, rotate: boolean, area: "admin" | "customer") {
  return (await replaceSession(token, rotate, area))?.token ?? null;
}
