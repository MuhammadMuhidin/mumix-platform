import { z } from 'zod';
import { call, optional } from './backend';
import { asset, invitation, order, responses, type Order } from './contracts';
import type { requireSession } from './session';

type Session = Awaited<ReturnType<typeof requireSession>>;
export const listOrders = (session: Session) => call('order', '/orders', z.array(order), session);
export const loadInvitation = (orderId: string, session: Session) => optional(
  call('invitation', `/orders/${orderId}/invitation`, invitation, session), 'INVITATION_NOT_FOUND',
);
export const loadResponses = (orderId: string, offset: number, limit: number, session: Session) => call(
  'invitation', `/orders/${orderId}/invitation/responses?offset=${offset}&limit=${limit}`, responses, session,
);
export const loadAssets = (order: Order, session: Session) => call(
  'media', `/orders/${order.id}/media?expectedVersion=${order.version}`, z.array(asset), session,
);
