import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { FastifyRequest } from 'fastify';
import Fastify from 'fastify';
import { registerHealthRoutes } from '@/modules/health';
import { registerInvitationRoutes, type createInvitationsUseCases } from '@/modules/invitations';
import type { createAuthClient } from '@/shared/service-client';
import { registerMusicRoutes, type createMusicUseCases } from '@/modules/music';
import { ApiError } from '@/shared/http';

interface AppDependencies {
  invitations: ReturnType<typeof createInvitationsUseCases>;
  auth: ReturnType<typeof createAuthClient>;
  trustProxy?: string;
  mediaDeliveryToken?: string;
  music?: ReturnType<typeof createMusicUseCases>;
  getThemePresentation?: (themeId: string) => Promise<unknown>;
  listThemeCatalog?: () => Promise<unknown>;
  listAdminThemes?: () => Promise<unknown>;
  updateThemePricing?: (themeId: string, expectedVersion: number, price: number, originalPrice: number) => Promise<unknown>;
}

export function createApp(checkReadiness: () => Promise<void>, logger = true, api?: AppDependencies) {
  const app = Fastify({
    logger: logger && {
      redact: [
        'password', 'passwordHash', 'cookie', 'authorization', 'sessionToken',
        '*.password', '*.passwordHash', '*.cookie', '*.authorization', '*.sessionToken',
        'req.headers.cookie', 'req.headers.authorization', 'req.headers["x-media-publication-token"]', "res.headers['set-cookie']",
      ],
    },
    trustProxy: api?.trustProxy,
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
  });

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    reply.header('cache-control', 'no-store');
  });
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      return reply.code(error.statusCode).send({
        success: false, error: { code: error.code, message: error.message },
      });
    }
    if (error instanceof Error && 'statusCode' in error
      && typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send({
        success: false, error: { code: 'INVALID_REQUEST', message: 'Request could not be processed' },
      });
    }
    request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Request failed');
    return reply.code(500).send({
      success: false, error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({
    success: false, error: { code: 'NOT_FOUND', message: 'Route not found' },
  }));
  registerHealthRoutes(app, checkReadiness);
  const listThemeCatalog = api?.listThemeCatalog;
  if (listThemeCatalog) {
    app.get('/themes/catalog', async () => ({
      success: true, data: await listThemeCatalog(),
    }));
  }
  const management = api;
  if (management?.listAdminThemes && management.updateThemePricing) {
    const adminAuthenticate = management.auth.authenticate;
    const readThemes = management.listAdminThemes;
    const updatePricing = management.updateThemePricing;
    async function requireThemeAdmin(request: FastifyRequest) {
      const authorization = request.headers.authorization;
      if (!authorization || !/^Bearer [A-Za-z0-9_-]{43}$/i.test(authorization)) {
        throw new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
      }
      const user = await adminAuthenticate(authorization, request.id);
      if (user.role !== 'ADMIN') throw new ApiError(403, 'FORBIDDEN', 'Admin access is required');
    }
    const themeParams = z.strictObject({
      themeId: z.string().min(1).max(128).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    });
    const pricing = z.strictObject({
      expectedVersion: z.int().min(1).max(2_147_483_647),
      price: z.int().min(0).max(2_000_000_000),
      originalPrice: z.int().min(1).max(2_000_000_000),
    }).refine((value) => value.originalPrice > value.price, {
      message: 'Crossed-out price must be higher than displayed price',
    });
    app.get('/admin/themes', async (request) => {
      await requireThemeAdmin(request);
      return { success: true, data: await readThemes() };
    });
    app.patch('/admin/themes/:themeId/pricing', async (request) => {
      await requireThemeAdmin(request);
      const params = themeParams.safeParse(request.params);
      const body = pricing.safeParse(request.body);
      if (!params.success || !body.success) throw new ApiError(400, 'INVALID_THEME_PRICING', 'Invalid theme pricing');
      return { success: true, data: await updatePricing(
        params.data.themeId, body.data.expectedVersion, body.data.price, body.data.originalPrice,
      ) };
    });
  }
  const getThemePresentation = api?.getThemePresentation;
  if (getThemePresentation) {
    app.get('/theme-presentations/:themeId', async (request) => {
      const parsed = z.strictObject({
        themeId: z.string().min(1).max(128).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      }).safeParse(request.params);
      if (!parsed.success) throw new ApiError(400, 'INVALID_THEME_ID', 'Invalid theme ID');
      return { success: true, data: await getThemePresentation(parsed.data.themeId) };
    });
  }
  if (api?.music) registerMusicRoutes(app, api.music, api.auth);
  if (api) registerInvitationRoutes(app, api.invitations, api.auth, api.mediaDeliveryToken);
  return app;
}
