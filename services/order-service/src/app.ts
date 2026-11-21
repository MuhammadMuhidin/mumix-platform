import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import { registerHealthRoutes } from '@/modules/health';

export function createApp(checkReadiness: () => Promise<void>, logger = true) {
  const app = Fastify({
    logger: logger && {
      redact: [
        'password', 'passwordHash', 'cookie', 'authorization', 'sessionToken',
        '*.password', '*.passwordHash', '*.cookie', '*.authorization', '*.sessionToken',
        'req.headers.cookie', 'req.headers.authorization', "res.headers['set-cookie']",
      ],
    },
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
  });

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });
  registerHealthRoutes(app, checkReadiness);
  return app;
}
