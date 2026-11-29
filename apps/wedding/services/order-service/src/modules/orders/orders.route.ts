import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { createAuthClient } from '@/shared/auth-client';
import { ApiError, emptyObject, parseRequest } from '@/shared/http';
import type { createOrdersUseCases } from './orders.usecase';

const themeIdSchema = z.string().min(1).max(128).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);

const emptyRequest = z.strictObject({ params: emptyObject, body: z.undefined() });
const assignmentRequest = z.strictObject({
  params: emptyObject,
  body: z.strictObject({ customerId: z.uuid(), themeId: themeIdSchema }),
});
const statusRequest = z.strictObject({ params: z.strictObject({ id: z.uuid() }), body: z.undefined() });
const themeStatusChange = z.strictObject({
  params: z.strictObject({ themeId: themeIdSchema }),
  body: z.strictObject({ expectedVersion: z.int().min(1).max(2_147_483_647), active: z.boolean() }),
});
const transitionRequest = statusRequest.extend({
  body: z.strictObject({
    status: z.enum(['LIVE', 'EXPIRED']),
    expectedVersion: z.int().min(1).max(2_147_483_647),
  }),
});

function digest(value: string) {
  return createHash('sha256').update(value).digest();
}

export function registerOrdersRoutes(
  app: FastifyInstance,
  orders: ReturnType<typeof createOrdersUseCases>,
  auth: Pick<ReturnType<typeof createAuthClient>, 'authenticate'>,
  internalToken: string | undefined,
) {
  const internalAuthorization = internalToken && digest(`Bearer ${internalToken}`);

  async function requireRole(request: FastifyRequest, role: 'ADMIN' | 'CUSTOMER') {
    const authorization = request.headers.authorization;
    if (!authorization || !/^Bearer [A-Za-z0-9_-]{43}$/i.test(authorization)) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
    }
    const user = await auth.authenticate(authorization, request.id);
    if (user.role !== role) throw new ApiError(403, 'FORBIDDEN', `${role} access is required`);
    return { user, authorization };
  }

  app.post('/admin/orders', async (request, reply) => {
    const { authorization, user } = await requireRole(request, 'ADMIN');
    const { body } = parseRequest(assignmentRequest, request);
    const data = await orders.assign(body.customerId, body.themeId, authorization, request.id);
    request.log.info({ actorId: user.id, customerId: body.customerId, themeId: body.themeId }, 'Order assigned');
    return reply.code(201).send({ success: true, data });
  });

  app.get('/admin/themes', async (request) => {
    await requireRole(request, 'ADMIN');
    parseRequest(emptyRequest, request);
    return { success: true, data: await orders.listThemes() };
  });

  app.patch('/admin/themes/:themeId/availability', async (request) => {
    const { user } = await requireRole(request, 'ADMIN');
    const { params, body } = parseRequest(themeStatusChange, request);
    const data = await orders.changeTheme(params.themeId, body.expectedVersion, body.active);
    request.log.info({ actorId: user.id, themeId: params.themeId, active: body.active }, 'Theme availability changed');
    return { success: true, data };
  });

  app.get('/admin/orders/pending', async (request) => {
    await requireRole(request, 'ADMIN');
    parseRequest(emptyRequest, request);
    return { success: true, data: await orders.pending() };
  });

  app.get('/admin/monitoring', async (request) => {
    const { authorization } = await requireRole(request, 'ADMIN');
    parseRequest(emptyRequest, request);
    return { success: true, data: await orders.monitoring(authorization, request.id) };
  });

  app.get('/orders', async (request) => {
    const { user } = await requireRole(request, 'CUSTOMER');
    parseRequest(emptyRequest, request);
    return { success: true, data: await orders.list(user.id) };
  });

  app.get('/orders/history', async (request) => {
    const { user } = await requireRole(request, 'CUSTOMER');
    parseRequest(emptyRequest, request);
    return { success: true, data: await orders.history(user.id) };
  });

  function requireService(request: FastifyRequest) {
    const authorization = request.headers.authorization;
    if (!internalAuthorization || !authorization || !timingSafeEqual(digest(authorization), internalAuthorization)) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'A valid service credential is required');
    }
  }

  app.get('/internal/themes/availability', async (request) => {
    requireService(request);
    parseRequest(emptyRequest, request);
    return { success: true, data: await orders.listThemes() };
  });

  app.get('/internal/orders/:id/status', async (request) => {
    requireService(request);
    const { params } = parseRequest(statusRequest, request);
    return { success: true, data: await orders.readInternal(params.id) };
  });

  app.patch('/internal/orders/:id/status', async (request) => {
    requireService(request);
    const { params, body } = parseRequest(transitionRequest, request);
    return { success: true, data: await orders.transition(params.id, body.expectedVersion, body.status) };
  });
}
