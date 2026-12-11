import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyReply, type FastifyRequest, type FastifyServerOptions } from 'fastify';
import { createAdminGuard, registerAuthRoutes, type createAuthUseCases } from '@/modules/auth';
import { registerHealthRoutes } from '@/modules/health';
import { registerUsersRoutes, type createUsersUseCases } from '@/modules/users';
import { ApiError } from '@/shared/http';
import { createLogger } from '@/shared/logger';
import { registerRecoveryRoutes } from '@/modules/auth/recovery.route';
import type { WeddingRecovery } from '@/modules/auth/customer-recovery';

interface AppDependencies {
  checkReadiness: () => Promise<void>;
  trustProxy?: boolean;
  auth: ReturnType<typeof createAuthUseCases>;
  users: ReturnType<typeof createUsersUseCases>;
  recovery: Pick<WeddingRecovery, 'request' | 'consume' | 'confirmEmailChange'>;
}

function handleError(error: unknown, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof ApiError) {
    return reply.code(error.statusCode).send({
      success: false, error: { code: error.code, message: error.message },
    });
  }

  // Fastify parser errors can contain request content. Use fixed public messages.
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
}

export function createApp({ checkReadiness, auth, users, trustProxy, recovery }: AppDependencies, logger = true) {
  const options: FastifyServerOptions = {
    ...(logger ? { loggerInstance: createLogger() } : { logger: false }),
    // Trust only the immediate BFF hop, never the entire forwarded chain.
    trustProxy: trustProxy ? (address: string, hop: number) => address.length > 0 && hop === 0 : false,
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
    frameworkErrors(error, request, reply) {
      reply.header('x-request-id', request.id);
      return handleError(error, request, reply);
    },
  };
  const app = Fastify(options);

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  app.setErrorHandler(handleError);

  app.setNotFoundHandler((_request, reply) => reply.code(404).send({
    success: false, error: { code: 'NOT_FOUND', message: 'Route not found' },
  }));

  registerHealthRoutes(app, checkReadiness);
  registerAuthRoutes(app, auth);
  registerRecoveryRoutes(app, recovery);
  registerUsersRoutes(app, users, createAdminGuard(auth));
  return app;
}
