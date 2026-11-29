import { z } from "zod";
import { adminTask } from "@/modules/auth/guards";
import { grantCredential } from "@/modules/auth/service";
import { platformEvent } from "@/modules/audit/service";
import type { Tx } from "@/shared/db";
import { missing, conflict } from "@/shared/errors";
export const emailSchema = z.email().trim().toLowerCase().max(254);
export const createCustomerInput = z.strictObject({ email: emailSchema });
export const accountInput = z.strictObject({
  customerId: z.uuid(),
  action: z.enum(["SUSPEND", "RESTORE", "RESET"]),
});
export async function lockCustomer(tx: Tx, id: string) {
  const [a] = await tx.$queryRaw<
    { id: string; status: "ACTIVE" | "SUSPENDED"; tenant_id: string }[]
  >`SELECT a.id,a.status::text,t.id AS tenant_id FROM accounts a JOIN tenants t ON t.owner_id=a.id WHERE a.id=${id}::uuid AND a.role='CUSTOMER' FOR UPDATE OF a`;
  if (!a) throw missing();
  await tx.$executeRaw`SELECT lock_tenant(${a.tenant_id}::uuid)`;
  return a;
}
export function createCustomer(
  token: string | undefined,
  input: z.infer<typeof createCustomerInput>,
  requestId: string,
) {
  return adminTask(token, async (tx, admin) => {
    const a = await tx.account.create({
      data: { email: input.email, role: "CUSTOMER", tenant: { create: {} } },
      select: { id: true },
    });
    const credential = await grantCredential(tx, a.id);
    await platformEvent(tx, admin, "CUSTOMER_CREATED", a.id, requestId);
    return { id: a.id, credential };
  });
}
export function changeAccount(
  token: string | undefined,
  input: z.infer<typeof accountInput>,
  requestId: string,
) {
  return adminTask(token, async (tx, admin) => {
    const a = await lockCustomer(tx, input.customerId);
    if ((input.action === "RESTORE") !== (a.status === "SUSPENDED"))
      throw conflict();
    let credential: string | undefined;
    if (input.action === "RESET") credential = await grantCredential(tx, a.id);
    else {
      await tx.account.update({
        where: { id: a.id },
        data: { status: input.action === "SUSPEND" ? "SUSPENDED" : "ACTIVE" },
      });
      if (input.action === "SUSPEND") {
        await tx.session.updateMany({
          where: { user_id: a.id, revoked_at: null },
          data: { revoked_at: new Date() },
        });
        await tx.credential.deleteMany({ where: { user_id: a.id } });
      }
    }
    await platformEvent(tx, admin, "CUSTOMER_" + input.action, a.id, requestId);
    return { id: a.id, credential };
  });
}
export function adminOverview(
  token: string | undefined,
  page = 1,
  planPage = 1,
) {
  return adminTask(token, async (tx) => {
    const offset = (page - 1) * 50;
    const customers = await tx.$queryRaw<
      {
        id: string;
        email: string;
        status: string;
        entitlement: string;
        endsAt: Date | null;
      }[]
    >`SELECT a.id,a.email,a.status::text,effective_subscription(t.id) AS entitlement,s.ends_at AS "endsAt" FROM accounts a JOIN tenants t ON t.owner_id=a.id LEFT JOIN subscriptions s ON s.tenant_id=t.id ORDER BY a.email LIMIT 50 OFFSET ${offset}`;
    const plans = await tx.plan.findMany({
      orderBy: [{ price: "asc" }, { days: "asc" }, { name: "asc" }, { id: "asc" }],
      skip: (planPage - 1) * 50,
      take: 50,
      select: {
        id: true,
        name: true,
        description: true,
        days: true,
        price: true,
        available: true,
      },
    });
    return {
      customers,
      plans: plans.map((p) => ({ ...p, price: p.price.toString() })),
    };
  });
}

export function platformSummary(token: string | undefined) {
  return adminTask(token, async (tx) => {
    const [metrics] = await tx.$queryRaw<
      {
        customers: number;
        suspended: number;
        active: number;
        expired: number;
        plans: number;
      }[]
    >`
      SELECT count(*)::int AS customers,
        count(*) FILTER (WHERE a.status='SUSPENDED')::int AS suspended,
        count(*) FILTER (WHERE a.status='ACTIVE' AND s.revoked_at IS NULL AND clock_timestamp()>=s.starts_at
          AND clock_timestamp()<s.ends_at)::int AS active,
        count(*) FILTER (WHERE s.revoked_at IS NULL AND clock_timestamp()>=s.ends_at)::int AS expired,
        (SELECT count(*)::int FROM plans WHERE available) AS plans
      FROM tenants t JOIN accounts a ON a.id=t.owner_id LEFT JOIN subscriptions s ON s.tenant_id=t.id`;
    return metrics;
  });
}

export function platformActivity(token: string | undefined) {
  return adminTask(token, (tx) =>
    tx.platformAudit.findMany({
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      take: 20,
      select: { id: true, action: true, created_at: true },
    }),
  );
}

export function availablePlans(token: string | undefined) {
  return adminTask(token, (tx) =>
    tx.plan.findMany({
      where: { available: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
    }),
  );
}
