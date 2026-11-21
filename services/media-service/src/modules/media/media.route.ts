import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ApiError, parseRequest } from '@/shared/http';
import type { createMediaUseCases } from './media.usecase';

const orderParams = z.strictObject({ orderId: z.uuid() });
const assetParams = orderParams.extend({ id: z.uuid() });
const version = z.int().min(1).max(2_147_483_647);
const uploadRequest = z.strictObject({
  params: orderParams,
  body: z.strictObject({
    expectedVersion: version,
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'video/mp4']),
    sizeBytes: z.int().positive(),
    replacesId: z.uuid().optional(),
  }),
});
const assetRequest = z.strictObject({
  params: assetParams,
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
) {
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
