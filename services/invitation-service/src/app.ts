import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import Fastify from 'fastify';
import { registerHealthRoutes } from '@/modules/health';
import { registerInvitationRoutes, type createInvitationsUseCases } from '@/modules/invitations';
import type { createAuthClient } from '@/shared/service-client';
import { ApiError } from '@/shared/http';

interface AppDependencies {
  invitations: ReturnType<typeof createInvitationsUseCases>;
  auth: ReturnType<typeof createAuthClient>;
  trustProxy?: string;
  mediaDeliveryToken?: string;
  getThemePresentation?: (themeId: string) => Promise<unknown>;
  listThemeCatalog?: () => Promise<unknown>;
}

export function createApp(checkReadiness: () => Promise<void>, logger = true, api?: AppDependencies) {
  const app = Fastify({
    logger: logger && {
      redact: [
        'password', 'passwordHash', 'cookie', 'authorization', 'sessionToken',
        '*.password', '*.passwordHash', '*.cookie', '*.authorization', '*.sessionToken',
        'req.headers.cookie', 'req.headers.authorization', "res.headers['set-cookie']",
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
  if (api) registerInvitationRoutes(app, api.invitations, api.auth, api.mediaDeliveryToken);
  return app;
}
