import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const healthQuery = z.object({}).strict();

export function registerHealthRoutes(app: FastifyInstance, checkReadiness: () => Promise<void>) {
  app.get('/health', async (request, reply) => {
    if (!healthQuery.safeParse(request.query).success) {
      return reply.code(400).send({
        success: false,
        error: { code: 'INVALID_QUERY', message: 'Unexpected health query parameters' },
      });
    }

    try {
      await checkReadiness();
      return { success: true, data: { status: 'ok' } };
    } catch {
      return reply.code(503).send({
        success: false,
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Service dependencies are unavailable' },
      });
    }
  });
}
