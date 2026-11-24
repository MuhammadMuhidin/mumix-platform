import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ApiError, emptyObject, parseRequest } from '@/shared/http';
import type { createMediaUseCases } from './media.usecase';

const orderParams = z.strictObject({ orderId: z.uuid() });
const assetParams = orderParams.extend({ id: z.uuid() });
const version = z.int().min(1).max(2_147_483_647);
const uploadRequest = z.strictObject({
  params: orderParams,
  query: emptyObject,
  body: z.strictObject({
    expectedVersion: version,
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'video/mp4']),
    sizeBytes: z.int().positive(),
    replacesId: z.uuid().optional(),
  }),
});
const assetRequest = z.strictObject({
  params: assetParams,
  query: emptyObject,
  body: z.strictObject({ expectedVersion: version }),
});

function access(request: FastifyRequest, orderId: string, expectedVersion: number) {
  const authorization = request.headers.authorization;
  if (!authorization || !/^Bearer [A-Za-z0-9_-]{43}$/i.test(authorization)) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
  }
  return { orderId, expectedVersion, authorization, requestId: request.id };
}

export function registerMediaRoutes(
  app: FastifyInstance,
  media: ReturnType<typeof createMediaUseCases>,
  enqueue: (assetId: string) => Promise<unknown>,
  deliveryToken?: string,
) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  const credential = deliveryToken && digest(`Bearer ${deliveryToken}`);

  app.get('/internal/orders/:orderId/media/:id', async (request) => {
    if (!credential || !timingSafeEqual(credential, digest(request.headers.authorization ?? ''))) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'A valid service credential is required');
    }
    const { params } = parseRequest(z.strictObject({ params: assetParams, query: emptyObject, body: z.undefined() }), request);
    return { success: true, data: await media.resolveDownload(params.orderId, params.id) };
  });

  app.get('/orders/:orderId/media', async (request) => {
    const { params, query } = parseRequest(z.strictObject({
      params: orderParams,
      query: z.strictObject({ expectedVersion: z.string().regex(/^\d{1,10}$/).transform(Number).pipe(version) }),
      body: z.undefined(),
    }), request);
    return { success: true, data: await media.list(access(request, params.orderId, query.expectedVersion)) };
  });

  app.post('/orders/:orderId/media/publish', async (request) => {
    const { params, body } = parseRequest(z.strictObject({
      params: orderParams, query: emptyObject,
      body: z.strictObject({ expectedVersion: version, invitationVersion: version,
        revisions: z.array(z.string().max(256)).max(14) }),
    }), request);
    return { success: true, data: await media.publish(access(request, params.orderId, body.expectedVersion), body.invitationVersion, body.revisions) };
  });

  app.post('/orders/:orderId/media/uploads', async (request, reply) => {
    const { params, body } = parseRequest(uploadRequest, request);
    const data = await media.reserve(access(request, params.orderId, body.expectedVersion), body);
    return reply.code(201).send({ success: true, data });
  });

  app.post('/orders/:orderId/media/:id/confirm', async (request) => {
    const { params, body } = parseRequest(assetRequest, request);
    const data = await media.confirm(access(request, params.orderId, body.expectedVersion), params.id);
    if (!data.variants) {
      // The worker also reconciles committed assets if Redis or this process fails here.
      await enqueue(data.id).catch(() => { request.log.warn({ assetId: data.id }, 'Media enqueue deferred'); });
    }
    return { success: true, data };
  });

  app.delete('/orders/:orderId/media/:id', async (request, reply) => {
    const { params, body } = parseRequest(assetRequest, request);
    await media.remove(access(request, params.orderId, body.expectedVersion), params.id);
    return reply.code(204).send();
  });
}
