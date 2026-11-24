import { z } from 'zod';
import { ApiError } from '@/shared/http';

const orderList = z.strictObject({
  success: z.literal(true),
  data: z.array(z.strictObject({
    id: z.uuid(),
    customerId: z.uuid(),
    themeId: z.string(),
    status: z.enum(['ASSIGNED', 'LIVE', 'EXPIRED']),
    version: z.int().positive(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })),
});

export interface MediaAccess {
  orderId: string;
  expectedVersion: number;
  authorization: string;
  requestId: string;
}

export function createOrderGuard(baseUrl: string, invitationUrl?: string) {
  return async ({ orderId, expectedVersion, authorization, requestId }: MediaAccess, mutable = false) => {
    const unavailable = new ApiError(503, 'ORDER_UNAVAILABLE', 'Order service is unavailable');
    const response = await fetch(new URL('/orders', baseUrl), {
      headers: { authorization, 'x-request-id': requestId },
      signal: AbortSignal.timeout(1500),
      redirect: 'error',
    }).catch(() => { throw unavailable; });

    if (response.status === 401 || response.status === 403) {
      const code = response.status === 401 ? 'UNAUTHENTICATED' : 'FORBIDDEN';
      throw new ApiError(response.status, code, 'A customer session is required');
    }
    if (!response.ok) throw unavailable;

    const parsed = orderList.safeParse(await response.json().catch(() => { throw unavailable; }));
    if (!parsed.success) throw unavailable;
    const order = parsed.data.data.find(({ id }) => id === orderId);
    if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order was not found');
    if (order.status === 'EXPIRED') throw new ApiError(410, 'ORDER_EXPIRED', 'Order has expired');
    if (mutable && order.status !== 'ASSIGNED') throw new ApiError(409, 'MEDIA_LOCKED', 'Published media is locked');
    if (order.version !== expectedVersion) {
      throw new ApiError(409, 'ORDER_CONFLICT', 'Order is locked or its version has changed');
    }
    // Invitation status is authoritative even if the order-sync outbox is delayed.
    if (mutable && invitationUrl) {
      const current = await fetch(new URL(`/orders/${orderId}/invitation`, invitationUrl), {
        headers: { authorization, 'x-request-id': requestId }, signal: AbortSignal.timeout(1500), redirect: 'error',
      }).catch(() => { throw unavailable; });
      const payload: unknown = await current.json().catch(() => null);
      if (current.status === 404 && z.object({ error: z.object({ code: z.literal('INVITATION_NOT_FOUND') }) }).safeParse(payload).success) return;
      const parsedStatus = z.object({ success: z.literal(true), data: z.object({ status: z.enum(['ASSIGNED', 'LIVE', 'EXPIRED']) }) }).safeParse(payload);
      if (!current.ok || !parsedStatus.success) throw unavailable;
      if (parsedStatus.data.data.status !== 'ASSIGNED') throw new ApiError(409, 'MEDIA_LOCKED', 'Published media is locked');
    }
  };
}
