import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ApiError, emptyObject, parseRequest } from '@/shared/http';
import type { createAuthClient } from '@/shared/service-client';
import type { createMusicUseCases } from './music.usecase';

const trackParams = z.strictObject({ id: z.uuid() });
const themeParams = z.strictObject({ themeId: z.string().max(128).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) });
const noInput = z.strictObject({ params: emptyObject, query: emptyObject, body: z.undefined() });
const maxBytes = 5 * 1024 * 1024;

function decode(value: string) {
  try { return decodeURIComponent(value); } catch { return ''; }
}

export function registerMusicRoutes(
  app: FastifyInstance,
  music: ReturnType<typeof createMusicUseCases>,
  auth: ReturnType<typeof createAuthClient>,
) {
  async function session(request: FastifyRequest, admin = false) {
    const authorization = request.headers.authorization;
    if (!authorization || !/^Bearer [A-Za-z0-9_-]{43}$/i.test(authorization)) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
    }
    const user = await auth.authenticate(authorization, request.id);
    if (admin && user.role !== 'ADMIN') throw new ApiError(403, 'FORBIDDEN', 'Admin access is required');
    return user;
  }

  app.addContentTypeParser('audio/mpeg', { parseAs: 'buffer', bodyLimit: maxBytes }, (_request, body, done) => done(null, body));

  app.get('/admin/music', async (request) => {
    await session(request, true);
    parseRequest(noInput, request);
    return { success: true, data: await music.listAdmin() };
  });

  app.get('/music/catalog', async (request) => {
    await session(request);
    parseRequest(noInput, request);
    return { success: true, data: await music.listCatalog() };
  });

  app.put('/admin/music/:id', { bodyLimit: maxBytes, onRequest: async (request) => { await session(request, true); } },
    async (request) => {
      const { params, body } = parseRequest(noInput.extend({
        params: trackParams, body: z.instanceof(Buffer).refine((bytes) => bytes.length > 0),
      }), request);
      const metadata = z.strictObject({
        title: z.string().max(1440).transform(decode).pipe(z.string().trim().min(1).max(120)),
        license: z.string().max(6000).transform(decode).pipe(z.string().trim().min(1).max(500)),
      }).safeParse({ title: request.headers['x-music-title'], license: request.headers['x-music-license'] });
      if (!metadata.success) throw new ApiError(400, 'INVALID_REQUEST', 'Title and license are required');
      return { success: true, data: await music.upload(params.id, metadata.data.title, metadata.data.license, body, request.id) };
    });

  app.patch('/admin/music/:id', async (request) => {
    await session(request, true);
    const { params, body } = parseRequest(noInput.extend({
      params: trackParams, body: z.strictObject({ status: z.enum(['ACTIVE', 'ARCHIVED', 'BLOCKED']) }),
    }), request);
    return { success: true, data: await music.setStatus(params.id, body.status) };
  });

  app.patch('/admin/themes/:themeId/music', async (request) => {
    await session(request, true);
    const { params, body } = parseRequest(noInput.extend({
      params: themeParams,
      body: z.strictObject({ expectedVersion: z.int().min(1).max(2_147_483_647), musicId: z.uuid().nullable() }),
    }), request);
    return { success: true, data: await music.setDemo(params.themeId, body.expectedVersion, body.musicId) };
  });

  app.get('/music/catalog/:id', async (request) => {
    const user = await session(request);
    const { params } = parseRequest(noInput.extend({ params: trackParams }), request);
    return { success: true, data: await music.preview(params.id, user.role) };
  });

  app.get('/music/demo/:themeId/:id', async (request) => {
    const { params } = parseRequest(noInput.extend({ params: themeParams.extend(trackParams.shape) }), request);
    return { success: true, data: await music.demo(params.themeId, params.id, request.id) };
  });
}
