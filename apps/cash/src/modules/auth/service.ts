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
const invalid = () =>
  new Fault(401, "Kredensial tidak valid atau sudah kedaluwarsa.");
async function issue(tx: Tx, id: string, deadline?: Date) {
  const token = opaque();
  await tx.$executeRaw`INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(${digest(token)},${id}::uuid,COALESCE(${deadline ?? null}::timestamptz,clock_timestamp()+interval '12 hours'))`;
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
    !account
  )
    throw invalid();
  return db("control").$transaction(async (tx) => {
    const [a] = await tx.$queryRaw<
      { role: "ADMIN" | "CUSTOMER"; must_change_password:boolean }[]
    >`SELECT role::text,must_change_password FROM accounts WHERE id=${account.id}::uuid AND status='ACTIVE' AND password_hash=${account.password_hash} AND (NOT must_change_password OR temporary_password_expires_at>clock_timestamp()) FOR SHARE`;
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
    return { role: a.role, token: await issue(tx, account.id), mustChangePassword:a.must_change_password };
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
export async function redeem(
  token: string,
  password: string,
  ip: string,
  requestId: string,
) {
  await limit("control", "redeem", ip, 30, 900);
  const h = digest(token);
  const credential = await db("control").credential.findUnique({
    where: { token_hash: h },
    select: { user_id: true },
  });
  if (!credential) throw invalid();
  const hash = await hashPassword(password);
  return db("control").$transaction(async (tx) => {
    const id = credential.user_id;
    const [a] = await tx.$queryRaw<
      { role: "ADMIN" | "CUSTOMER" }[]
    >`SELECT role::text FROM accounts WHERE id=${id}::uuid AND status='ACTIVE' AND password_hash IS NULL AND NOT must_change_password FOR UPDATE`;
    if (
      !a ||
      !(await tx.$executeRaw`DELETE FROM credentials WHERE token_hash=${h} AND user_id=${id}::uuid AND expires_at>clock_timestamp()`)
    )
      throw invalid();
    await tx.account.update({ where: { id }, data: { password_hash: hash } });
    await platformEvent(tx, id, "CREDENTIAL_REDEEMED", id, requestId);
    return { role: a.role, token: await issue(tx, id) };
  });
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
    await tx.account.update({where:{id:actor.user_id},data:{password_hash:nextHash,must_change_password:false,temporary_password_expires_at:null}});
    await tx.credential.deleteMany({where:{user_id:actor.user_id}});
    await tx.session.updateMany({where:{user_id:actor.user_id,revoked_at:null},data:{revoked_at:new Date()}});
    await platformEvent(tx,actor.user_id,role+"_PASSWORD_CHANGED",actor.user_id,requestId);
    return issue(tx,actor.user_id);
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
    const a = await (rotate ? authenticate(tx, token) : passwordIdentity(tx, token));
    if (!token) throw unauthenticated();
    // Serialize rotation with password changes and revalidate after acquiring the account lock.
    await tx.$queryRaw`SELECT id FROM accounts WHERE id=${a.user_id}::uuid FOR UPDATE`;
    await (rotate ? authenticate(tx, token) : passwordIdentity(tx, token));
    const old = await tx.session.findUnique({where:{token_hash:digest(token)},select:{expires_at:true}});
    if (!old || !(await tx.session.updateMany({where:{token_hash:digest(token),revoked_at:null},data:{revoked_at:new Date()}})).count) throw unauthenticated();
    return rotate ? await issue(tx, a.user_id, old.expires_at) : null;
  });
}
