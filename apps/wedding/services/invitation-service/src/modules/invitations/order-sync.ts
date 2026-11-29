import type { OrderStatusEvent, PrismaClient } from '@/generated/prisma/client';
import type { createOrderClient } from '@/shared/service-client';

export function createOrderSync(
  prisma: PrismaClient,
  orders: Pick<ReturnType<typeof createOrderClient>, 'transition'>,
  reportError: (error: unknown) => void,
) {
  async function deliver(event: OrderStatusEvent, orderId: string) {
    const where = { invitationId: event.invitationId, orderVersion: event.orderVersion };
    try {
      await orders.transition(orderId, event.status, event.orderVersion, event.requestId);
    } catch (error) {
      const deferred = await prisma.orderStatusEvent.updateMany({
        where, data: { nextAttemptAt: new Date(Date.now() + 5_000) },
      });
      if (deferred.count === 0) return true;
      reportError(error);
      return false;
    }
    await prisma.orderStatusEvent.deleteMany({ where });
    return true;
  }

  async function flush(invitationId: string): Promise<boolean> {
    for (;;) {
      const event = await prisma.orderStatusEvent.findFirst({
        where: { invitationId },
        include: { invitation: { select: { orderId: true } } },
        orderBy: { orderVersion: 'asc' },
      });
      if (!event) return true;
      if (event.nextAttemptAt.getTime() > Date.now()) return false;
      if (!await deliver(event, event.invitation.orderId)) return false;
    }
  }

  async function drain() {
    // An expiration can be delivered only after publication for the same order.
    const ready = await prisma.$queryRaw<{ invitationId: string }[]>`
      SELECT event."invitationId"
      FROM "OrderStatusEvent" AS event
      WHERE event."nextAttemptAt" <= CURRENT_TIMESTAMP
        AND NOT EXISTS (
          SELECT 1 FROM "OrderStatusEvent" AS earlier
          WHERE earlier."invitationId" = event."invitationId"
            AND earlier."orderVersion" < event."orderVersion"
        )
      ORDER BY event."nextAttemptAt"
      LIMIT 10
    `;
    const results = await Promise.allSettled(ready.map(({ invitationId }) => flush(invitationId)));
    for (const result of results) {
      if (result.status === 'rejected') reportError(result.reason);
    }
  }

  return {
    async flush(invitationId: string) {
      try {
        return await flush(invitationId);
      } catch (error) {
        reportError(error);
        return false;
      }
    },
    start() {
      let current: Promise<void> | undefined;
      const timer = setInterval(() => {
        if (current) return;
        current = drain().catch(reportError).finally(() => { current = undefined; });
      }, 1000);
      timer.unref();
      return async () => {
        clearInterval(timer);
        await current;
      };
    },
  };
}
