import { UnrecoverableError, Worker } from 'bullmq';
import type { FastifyBaseLogger } from 'fastify';
import { Redis } from 'ioredis';

export function createMediaWorker(redisUrl: string, logger: FastifyBaseLogger) {
  const redis = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const worker = new Worker('media', async () => {
    throw new UnrecoverableError('Media processing is not configured');
  }, { connection: redis });

  worker.on('error', (error) => {
    logger.error({ err: error }, 'Media worker error');
  });

  return {
    isReady: () => worker.isRunning() && redis.status === 'ready',
    async close() {
      try {
        await worker.close();
      } finally {
        redis.disconnect();
      }
    },
  };
}
