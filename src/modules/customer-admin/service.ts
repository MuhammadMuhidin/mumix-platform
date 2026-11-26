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
      orderBy: { name: "asc" },
      skip: (planPage - 1) * 50,
      take: 50,
      select: {
        id: true,
        name: true,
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
