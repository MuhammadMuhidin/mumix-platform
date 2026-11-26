import { db, type Tx } from "@/shared/db";
import { Fault, unauthenticated } from "@/shared/errors";
import { platformEvent } from "@/modules/audit/service";
import { limit } from "@/shared/rate-limit";
import {
  digest,
  hashPassword,
  opaque,
  passwordMatches,
  tokenPattern,
} from "./secrets";
import { authenticate } from "./guards";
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
      { role: "ADMIN" | "CUSTOMER" }[]
    >`SELECT role::text FROM accounts WHERE id=${account.id}::uuid AND status='ACTIVE' AND password_hash=${account.password_hash} FOR SHARE`;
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
    return { role: a.role, token: await issue(tx, account.id) };
  });
}
export async function grantCredential(tx: Tx, id: string) {
  const token = opaque();
  await tx.account.update({ where: { id }, data: { password_hash: null } });
  await tx.session.updateMany({
    where: { user_id: id, revoked_at: null },
    data: { revoked_at: new Date() },
  });
  await tx.$executeRaw`INSERT INTO credentials(user_id,token_hash,expires_at) VALUES(${id}::uuid,${digest(token)},clock_timestamp()+interval '30 minutes') ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at`;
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
    >`SELECT role::text FROM accounts WHERE id=${id}::uuid AND status='ACTIVE' FOR UPDATE`;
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
export async function sessionChange(
  token: string | undefined,
  rotate: boolean,
) {
  return db("control").$transaction(async (tx) => {
    const a = await authenticate(tx, token);
    if (!token) throw unauthenticated();
    const old = await tx.session.update({
      where: { token_hash: digest(token) },
      data: { revoked_at: new Date() },
      select: { expires_at: true },
    });
    return rotate ? await issue(tx, a.user_id, old.expires_at) : null;
  });
}
