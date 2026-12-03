import { db, type Tx } from "@/shared/db";
import { denied, unauthenticated, missing } from "@/shared/errors";
import { digest, tokenPattern } from "./secrets";
import {ssoRequired} from "./admin-sso.mjs";
type Identity = {
  user_id: string;
  role: "ADMIN" | "CUSTOMER";
  tenant_id: string | null;
  sso?: boolean;
};
async function checkAdminSso<T extends Identity>(tx:Tx,actor:T,token:string):Promise<T>{
  if(actor.role!=='ADMIN')return actor;
  const [state]=await tx.$queryRaw<{sso:boolean}[]>`SELECT admin_sso_session(${digest(token)}) AS sso`;
  if(!state||state.sso!==ssoRequired())throw unauthenticated();
  return {...actor,sso:state.sso};
}
export async function authenticate(tx: Tx, token?: string) {
  if (!token || !tokenPattern.test(token)) throw unauthenticated();
  const [actor] = await tx.$queryRaw<
    Identity[]
  >`SELECT * FROM principal(${digest(token)})`;
  if (!actor || !["ADMIN", "CUSTOMER"].includes(actor.role))
    throw unauthenticated();
  return checkAdminSso(tx,actor,token);
}
export async function passwordIdentity(tx: Tx, token?: string) {
  if (!token || !tokenPattern.test(token)) throw unauthenticated();
  const [actor] = await tx.$queryRaw<(Identity & {must_change_password:boolean})[]>`SELECT * FROM password_principal(${digest(token)})`;
  if (!actor || !["ADMIN", "CUSTOMER"].includes(actor.role)) throw unauthenticated();
  return checkAdminSso(tx,actor,token);
}
export function adminTask<T>(
  token: string | undefined,
  work: (tx: Tx, userId: string) => Promise<T>,
) {
  return db("control").$transaction(async (tx) => {
    const a = await authenticate(tx, token);
    if (a.role !== "ADMIN" || a.tenant_id !== null) throw denied();
    return work(tx, a.user_id);
  });
}
export type Entitlement = "PENDING" | "ACTIVE" | "EXPIRED" | "REVOKED";
export type TenantContext = {
  userId: string;
  tenantId: string;
  state: Entitlement;
};
export function customerTask<T>(
  token: string | undefined,
  write: boolean,
  work: (tx: Tx, ctx: TenantContext) => Promise<T>,
) {
  return db("tenant").$transaction(
    async (tx) => {
      const a = await authenticate(tx, token);
      if (a.role !== "CUSTOMER" || !a.tenant_id) throw denied();
      const tenant = a.tenant_id;
      if (write) await tx.$executeRaw`SELECT lock_tenant(${tenant}::uuid)`;
      await tx.$queryRaw`SELECT set_config('cash.tenant',${tenant},true)`;
      const [row] = await tx.$queryRaw<
        { state: Entitlement }[]
      >`SELECT effective_subscription(${tenant}::uuid) AS state`;
      if (
        !row ||
        !["PENDING", "ACTIVE", "EXPIRED", "REVOKED"].includes(row.state)
      )
        throw denied();
      if (write && row.state !== "ACTIVE") throw denied();
      return work(tx, {
        tenantId: tenant,
        userId: a.user_id,
        state: row.state,
      });
    },
    { isolationLevel: "ReadCommitted" },
  );
}
export async function ownProfile(tx: Tx, ctx: TenantContext, id: string) {
  const profile = await tx.profile.findFirst({
    where: { id, tenant_id: ctx.tenantId },
  });
  if (!profile) throw missing();
  return profile;
}
