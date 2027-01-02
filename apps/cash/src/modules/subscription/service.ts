import { z } from "zod";
import { adminTask } from "@/modules/auth/guards";
import { lockCustomer } from "@/modules/customer-admin/service";
import { platformEvent } from "@/modules/audit/service";
import { conflict, missing } from "@/shared/errors";
import { TRIAL_PLAN_ID } from "./trial";
export const planInput = z.strictObject({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(200).optional(),
  days: z.number().int().min(1).max(3660),
  price: z.string().regex(/^(0|[1-9][0-9]{0,17})$/),
  available: z.boolean(),
});
export function savePlan(
  token: string | undefined,
  input: z.infer<typeof planInput>,
  requestId: string,
) {
  return adminTask(token, async (tx, admin) => {
    const { id, ...fields } = input;
    if (id?.toLowerCase() === TRIAL_PLAN_ID) throw conflict();
    const data = { ...fields, price: BigInt(fields.price) };
    const p = id
      ? await tx.plan.update({ where: { id }, data, select: { id: true } })
      : await tx.plan.create({ data, select: { id: true } });
    await platformEvent(
      tx,
      admin,
      id ? "PLAN_UPDATED" : "PLAN_CREATED",
      p.id,
      requestId,
    );
    return p;
  });
}
export const grantInput = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("ACTIVATE"),
    customerId: z.uuid(),
    planId: z.uuid(),
  }),
  z.strictObject({
    action: z.literal("RENEW"),
    customerId: z.uuid(),
    planId: z.uuid(),
    expectedEnd: z.iso.datetime(),
  }),
  z.strictObject({ action: z.literal("REVOKE"), customerId: z.uuid() }),
]);
export function changeSubscription(
  token: string | undefined,
  input: z.infer<typeof grantInput>,
  requestId: string,
) {
  return adminTask(token, async (tx, admin) => {
    const a = await lockCustomer(tx, input.customerId);
    const t = a.tenant_id;
    const [row] = await tx.$queryRaw<
      { state: string }[]
    >`SELECT effective_subscription(${t}::uuid) AS state`;
    if (input.action === "REVOKE") {
      if (!["ACTIVE", "EXPIRED"].includes(row.state)) throw conflict();
      await tx.$executeRaw`UPDATE subscriptions SET revoked_at=clock_timestamp() WHERE tenant_id=${t}::uuid`;
    } else {
      const activate = input.action === "ACTIVATE";
      if (
        a.status !== "ACTIVE" ||
        (activate
          ? !["PENDING", "REVOKED"].includes(row.state)
          : !["ACTIVE", "EXPIRED"].includes(row.state))
      )
        throw conflict();
      if (input.action === "RENEW") {
        const prior = await tx.subscription.findUnique({
          where: { tenant_id: t },
          select: { ends_at: true },
        });
        if (prior?.ends_at.toISOString() !== input.expectedEnd)
          throw conflict();
      }
      if (input.planId.toLowerCase() === TRIAL_PLAN_ID) throw missing();
      const plan = await tx.plan.findFirst({
        where: { id: input.planId, available: true },
      });
      if (!plan) throw missing();
      await tx.$executeRaw`INSERT INTO subscriptions AS s (tenant_id,plan_id,plan_name,days,price,starts_at,ends_at) VALUES(${t}::uuid,${plan.id}::uuid,${plan.name},${plan.days},${plan.price},statement_timestamp(),statement_timestamp()+make_interval(days=>${plan.days}::int))
 ON CONFLICT(tenant_id) DO UPDATE SET plan_id=excluded.plan_id,plan_name=excluded.plan_name,days=excluded.days,price=excluded.price,revoked_at=NULL,
 starts_at=CASE WHEN ${activate} OR s.ends_at<=excluded.starts_at THEN excluded.starts_at ELSE s.starts_at END,
 ends_at=(CASE WHEN ${activate} THEN excluded.starts_at ELSE greatest(s.ends_at,excluded.starts_at) END)+make_interval(days=>excluded.days)`;
    }
    const s = await tx.subscription.findUniqueOrThrow({
      where: { tenant_id: t },
    });
    const snapshot = {
      planId: s.plan_id,
      name: s.plan_name,
      days: s.days,
      price: s.price.toString(),
      startsAt: s.starts_at.toISOString(),
      endsAt: s.ends_at.toISOString(),
    };
    await tx.subscriptionEvent.create({
      data: {
        tenant_id: t,
        actor_id: admin,
        action: input.action,
        snapshot,
        request_id: requestId,
      },
    });
    await platformEvent(
      tx,
      admin,
      "SUBSCRIPTION_" + input.action,
      a.id,
      requestId,
    );
    return snapshot;
  });
}
