// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.
import { createHmac } from 'node:crypto';
import { setTimeout, clearTimeout } from 'node:timers';
import { z } from 'zod';
import type { PrismaClient } from '@/generated/prisma/client';

type RelayJob = { kind: string; order_id: string; deadline: Date | null; valid_until: Date };
const orderSchema = z.object({ success: z.literal(true), data: z.object({
  id: z.uuid(), customerId: z.uuid(), status: z.enum(['ASSIGNED', 'LIVE', 'EXPIRED']),
}) });

export async function readNotificationOrder(url: string, token: string, orderId: string) {
  const response = await fetch(new URL('/internal/orders/' + orderId + '/status', url), {
    headers: { authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(1500),
  });
  if (!response.ok) throw new Error('NOTIFICATION_ORDER_UNAVAILABLE');
  const order = orderSchema.parse(await response.json()).data;
  if (order.id !== orderId) throw new Error('NOTIFICATION_ORDER_MISMATCH');
  return order;
}

// Domain outboxes hold IDs only. The receiving Auth outbox deduplicates retries.
export function startNotificationRelay(options: {
  prisma: PrismaClient; authUrl: string; token: string;
  resolve(job: RelayJob): Promise<string | null | undefined>;
  reportFailure(): void;
}) {
  const { prisma, authUrl, token, resolve, reportFailure } = options;
  const credential = createHmac('sha256', token).update('mumix/wedding/system-notification/v1').digest('hex');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = true;
  let work: Promise<void> | undefined;
  async function drain() {
    await prisma.$executeRaw`UPDATE notification_relay_outbox SET status='expired',updated_at=now()
      WHERE key IN (SELECT key FROM notification_relay_outbox WHERE status='queued' AND valid_until<=now() LIMIT 100)`;
    await prisma.$executeRaw`DELETE FROM notification_relay_outbox WHERE key IN
      (SELECT key FROM notification_relay_outbox WHERE status<>'queued' AND updated_at<now()-interval '30 days' LIMIT 100)`;
    const jobs = await prisma.$queryRaw<(RelayJob & { key: string })[]>`
      SELECT key,kind,order_id,deadline,valid_until FROM notification_relay_outbox
      WHERE status='queued' AND next_attempt_at<=now() AND valid_until>now()
      ORDER BY next_attempt_at,key LIMIT 5`;
    for (const job of jobs) {
      try {
        const accountId = await resolve(job);
        if (accountId === undefined) throw new Error('NOTIFICATION_SOURCE_NOT_READY');
        if (accountId === null) {
          await prisma.$executeRaw`UPDATE notification_relay_outbox SET status='expired',updated_at=now() WHERE key=${job.key} AND status='queued'`;
          continue;
        }
        const response = await fetch(new URL('/internal/system-notifications', authUrl), {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(1500),
          headers: { authorization: 'Bearer ' + credential, 'content-type': 'application/json' },
          body: JSON.stringify({kind:job.kind,orderId:job.order_id,accountId,deadline:job.deadline?.toISOString()??null,validUntil:job.valid_until.toISOString()}),
        });
        if (!response.ok) throw new Error('NOTIFICATION_RELAY_UNAVAILABLE');
        await prisma.$executeRaw`UPDATE notification_relay_outbox SET status='forwarded',updated_at=now() WHERE key=${job.key} AND status='queued'`;
      } catch {
        await prisma.$executeRaw`UPDATE notification_relay_outbox SET next_attempt_at=now()+interval '1 minute',updated_at=now() WHERE key=${job.key} AND status='queued'`;
        reportFailure();
      }
    }
  }
  const tick = () => {
    if (!running) return;
    work = drain().catch(reportFailure).finally(() => {
      if (running) { timer=setTimeout(tick,10_000); timer.unref(); }
    });
  };
  timer=setTimeout(tick,10_000);
  timer.unref();
  return async () => { running=false; clearTimeout(timer); await work; };
}
