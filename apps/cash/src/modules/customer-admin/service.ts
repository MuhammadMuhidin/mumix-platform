import { canResendReset } from '@/shared/password-email/recovery.mjs';
import { z } from "zod";
import { adminTask } from "@/modules/auth/guards";
import { recovery } from "@/modules/auth/customer-recovery";
import { platformEvent } from "@/modules/audit/service";
import type { Tx } from "@/shared/db";
import { missing, conflict, Fault } from "@/shared/errors";
import { normalizeEmail } from "@/shared/password-email/recovery.mjs";
const customerEmailSchema = z.string().transform((value, ctx) => {
  try { return normalizeEmail(value); }
  catch { ctx.addIssue({ code: 'custom', message: 'Email tidak valid.' }); return z.NEVER; }
});
export const emailSchema = z.union([customerEmailSchema, z.email().trim().toLowerCase().max(254)]);
export const createCustomerInput = z.strictObject({ email: customerEmailSchema });
export const accountInput = z.union([
  z.strictObject({ customerId: z.uuid(), action: z.enum(["SUSPEND", "RESTORE", "RESET", "RESEND_SETUP", "RESEND_RESET"]) }),
  z.strictObject({ customerId: z.uuid(), action: z.literal("CHANGE_EMAIL"), previousEmail: customerEmailSchema, email: customerEmailSchema }),
]);
export async function lockCustomer(tx: Tx, id: string) {
  const [a] = await tx.$queryRaw<
    { id: string; email: string; status: "ACTIVE" | "SUSPENDED"; tenant_id: string; setupPending: boolean }[]
  >`SELECT a.id,a.email,a.status::text,t.id AS tenant_id,
      (a.password_hash IS NULL) AS "setupPending"
     FROM accounts a JOIN tenants t ON t.owner_id=a.id WHERE a.id=${id}::uuid AND a.role='CUSTOMER' FOR UPDATE OF a`;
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
      select: { id: true, email: true },
    });
    if (!await recovery.issue(tx, { ...a, setupPending: true }, 'setup')) throw conflict();
    await platformEvent(tx, admin, "CUSTOMER_CREATED", a.id, requestId);
    return a;
  });
}
export function changeAccount(
  token: string | undefined,
  input: z.infer<typeof accountInput>,
  requestId: string,
) {
  return adminTask(token, async (tx, admin) => {
    const a = await lockCustomer(tx, input.customerId);
    if (input.action === "CHANGE_EMAIL") {
      if (a.status !== "ACTIVE" || a.email !== input.previousEmail || a.email === input.email) throw conflict();
      await tx.account.update({ where: { id: a.id }, data: { email: input.email, password_hash: null,
        must_change_password: false, temporary_password_expires_at: null } });
      await tx.session.updateMany({ where: { user_id: a.id, revoked_at: null }, data: { revoked_at: new Date() } });
      await tx.credential.deleteMany({ where: { user_id: a.id } });
      await recovery.revoke(tx, a.id);
      await recovery.queueEmailChangeNotice(tx, a.id, a.email);
      if (!await recovery.issue(tx, { id: a.id, email: input.email, setupPending: true }, 'setup')) throw conflict();
      await platformEvent(tx, admin, "CUSTOMER_EMAIL_CHANGED", a.id, requestId);
      return { id: a.id, email: input.email };
    }
    if ((input.action === "RESTORE") !== (a.status === "SUSPENDED"))
      throw conflict();
    if (input.action === "SUSPEND" || input.action === "RESTORE") {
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
        await recovery.revoke(tx, a.id);
      }
    } else {
      const purpose = input.action === 'RESEND_SETUP' ? 'setup' : 'reset';
      if (a.setupPending !== (purpose === 'setup') ||
          (input.action === 'RESEND_RESET' && !canResendReset(await recovery.status(tx, a.id)))) throw conflict();
      if (!await recovery.issue(tx, a, purpose)) throw new Fault(429, 'Email baru saja diminta. Coba lagi dalam satu menit.');
    }
    const event = input.action === 'RESET' ? 'RESET_EMAIL_QUEUED' : input.action;
    await platformEvent(tx, admin, "CUSTOMER_" + event, a.id, requestId);
    return { id: a.id, email: a.email };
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
