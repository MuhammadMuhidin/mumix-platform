import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ApiError, emptyObject, parseRequest } from '@/shared/http';
import type { createAuthClient } from '@/shared/service-client';
import type { createInvitationsUseCases } from './invitations.usecase';
import { draftContent } from './content.schema';

const version = z.int().min(1).max(2_147_483_647);
const orderParams = z.strictObject({ orderId: z.uuid() });
const slugParams = z.strictObject({ slug: z.string().min(3).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) });
const pagination = z.strictObject({
  offset: z.string().regex(/^\d{1,6}$/).transform(Number).default(0),
  limit: z.string().regex(/^\d{1,2}$/).transform(Number).pipe(z.int().min(1).max(50)).default(20),
});
const readOrder = z.strictObject({ params: orderParams, body: z.undefined(), query: emptyObject });
const readResponses = readOrder.extend({ query: pagination });
const save = readOrder.extend({
  body: z.strictObject({
    expectedVersion: z.int().min(0).max(2_147_483_647),
    slug: z.string().max(256),
    content: draftContent,
    musicId: z.uuid().nullable().optional(),
  }),
});
const transition = readOrder.extend({ body: z.strictObject({ expectedVersion: version }) });

const publicInvitation = z.strictObject({
  params: slugParams,
  body: z.undefined(),
  query: z.record(z.string().max(128), z.union([
    z.string().max(2048), z.array(z.string().max(2048)).max(10),
  ])),
});
const guestbook = publicInvitation.extend({ query: pagination });
const guest = z.strictObject({ name: z.string().trim().min(1).max(60), website: z.string().max(256).optional() });
const wish = publicInvitation.extend({
  query: emptyObject,
  body: guest.extend({ message: z.string().trim().min(1).max(500) }),
});
const rsvp = publicInvitation.extend({
  query: emptyObject,
  body: z.discriminatedUnion('attendance', [
    guest.extend({ attendance: z.literal('HADIR'), guestCount: z.int().min(1).max(10) }),
    guest.extend({ attendance: z.literal('TIDAK_HADIR'), guestCount: z.literal(0) }),
  ]),
});

export function registerInvitationRoutes(
  app: FastifyInstance,
  invitations: ReturnType<typeof createInvitationsUseCases>,
  auth: ReturnType<typeof createAuthClient>,
  mediaDeliveryToken?: string,
) {
  async function requireRole(request: FastifyRequest, role: 'ADMIN' | 'CUSTOMER') {
    const authorization = request.headers.authorization;
    if (!authorization || !/^Bearer [A-Za-z0-9_-]{43}$/i.test(authorization)) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
    }
    const user = await auth.authenticate(authorization, request.id);
    if (user.role !== role) throw new ApiError(403, 'FORBIDDEN', `${role} access is required`);
    return { customerId: user.id, authorization, requestId: request.id };
  }

  app.get('/orders/:orderId/invitation', async (request) => {
    const access = await requireRole(request, 'CUSTOMER');
    const { params } = parseRequest(readOrder, request);
    return { success: true, data: await invitations.read({ ...access, ...params }) };
  });

  app.put('/orders/:orderId/invitation', async (request, reply) => {
    const access = await requireRole(request, 'CUSTOMER');
    const { params, body } = parseRequest(save, request);
    const data = await invitations.save({ ...access, ...params }, body.expectedVersion, body.slug, body.content, body.musicId);
    return reply.code(body.expectedVersion === 0 ? 201 : 200).send({ success: true, data });
  });

  app.post('/orders/:orderId/invitation/publish', async (request, reply) => {
    const credential = mediaDeliveryToken && createHash('sha256').update(mediaDeliveryToken).digest();
    const supplied = request.headers['x-media-publication-token'];
    if (!credential || typeof supplied !== 'string' || !timingSafeEqual(credential, createHash('sha256').update(supplied).digest())) {
      throw new ApiError(403, 'FORBIDDEN', 'Publication requires the media coordinator');
    }
    const access = await requireRole(request, 'CUSTOMER');
    const { params, body } = parseRequest(transition, request);
    const { data, orderSynced } = await invitations.publish({ ...access, ...params }, body.expectedVersion);
    return reply.code(orderSynced ? 200 : 202).send({ success: true, data, meta: { orderSynced } });
  });

  app.get('/music/review/:orderId/:id', async (request) => {
    const access = await requireRole(request, 'CUSTOMER');
    const { params: { id, orderId } } = parseRequest(readOrder.extend({
      params: orderParams.extend({ id: z.uuid() }),
    }), request);
    return { success: true, data: await invitations.reviewMusic({ ...access, orderId }, id) };
  });

  app.get('/music/live/:slug/:id', async (request) => {
    const { params } = parseRequest(publicInvitation.extend({
      params: slugParams.extend({ id: z.uuid() }), query: emptyObject,
    }), request);
    return { success: true, data: await invitations.liveMusic(params.slug, params.id) };
  });

  app.get('/orders/:orderId/invitation/response-counts', async (request) => {
    const access = await requireRole(request, 'CUSTOMER');
    const { params } = parseRequest(readOrder, request);
    return { success: true, data: await invitations.responseCounts({ ...access, ...params }) };
  });

  app.get('/orders/:orderId/invitation/responses', async (request) => {
    const access = await requireRole(request, 'CUSTOMER');
    const { params, query } = parseRequest(readResponses, request);
    return { success: true, data: await invitations.responses({ ...access, ...params }, query.offset, query.limit) };
  });

  app.get('/admin/invitations/:orderId', async (request) => {
    await requireRole(request, 'ADMIN');
    const { params } = parseRequest(readOrder, request);
    return { success: true, data: await invitations.monitor(params.orderId) };
  });

  app.post('/admin/invitations/:orderId/expire', async (request, reply) => {
    await requireRole(request, 'ADMIN');
    const { params, body } = parseRequest(transition, request);
    const { data, orderSynced } = await invitations.expire(params.orderId, body.expectedVersion, request.id);
    return reply.code(orderSynced ? 200 : 202).send({ success: true, data, meta: { orderSynced } });
  });

  const digest = (value: string) => createHash('sha256').update(value).digest();
  const mediaCredential = mediaDeliveryToken && digest(`Bearer ${mediaDeliveryToken}`);

  app.get('/internal/public-invitations/:slug', async (request) => {
    if (!mediaCredential || !timingSafeEqual(mediaCredential, digest(request.headers.authorization ?? ''))) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'A valid service credential is required');
    }
    const { params } = parseRequest(publicInvitation.extend({ query: emptyObject }), request);
    return { success: true, data: await invitations.publicMediaOrder(params.slug) };
  });

  app.get('/:slug', async (request) => {
    const { params } = parseRequest(publicInvitation, request);
    return { success: true, data: await invitations.readPublic(params.slug) };
  });

  app.get('/:slug/wishes', async (request) => {
    const { params, query } = parseRequest(guestbook, request);
    return { success: true, data: await invitations.publicGuestbook(params.slug, query.offset, query.limit) };
  });

  app.post('/:slug/wishes', async (request, reply) => {
    const { params, body } = parseRequest(wish, request);
    const data = await invitations.wish(params.slug, request.ip, body);
    return reply.code(201).send({ success: true, data });
  });

  app.post('/:slug/rsvp', async (request, reply) => {
    const { params, body } = parseRequest(rsvp, request);
    const data = await invitations.rsvp(params.slug, request.ip, body);
    return reply.code(201).send({ success: true, data });
  });
}
