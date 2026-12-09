import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ApiError, emptyObject, parseRequest } from '@/shared/http';
import type { createMusicStorage } from './music.usecase';

const maxBytes = 5 * 1024 * 1024;
const read = z.strictObject({ params: z.strictObject({ id: z.uuid() }), query: emptyObject, body: z.undefined() });

export function registerMusicRoutes(app: FastifyInstance, music: ReturnType<typeof createMusicStorage>, token?: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  const credential = token && digest(`Bearer ${token}`);
  async function authorize(request: FastifyRequest) {
    if (!credential || !timingSafeEqual(credential, digest(request.headers.authorization ?? ''))) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'A valid service credential is required');
    }
  }
  app.addContentTypeParser('audio/mpeg', { parseAs: 'buffer', bodyLimit: maxBytes }, (_request, body, done) => done(null, body));
  app.put('/internal/music/:id', { onRequest: authorize, bodyLimit: maxBytes }, async (request, reply) => {
    const { params, body } = parseRequest(read.extend({
      body: z.instanceof(Buffer).refine((bytes) => bytes.length > 0),
    }), request);
    await music.upload(params.id, body, request.log);
    return reply.code(204).send();
  });
  app.get('/internal/music/:id', { onRequest: authorize }, async (request) => {
    const { params } = parseRequest(read, request);
    return { success: true, data: await music.resolve(params.id) };
  });
}
