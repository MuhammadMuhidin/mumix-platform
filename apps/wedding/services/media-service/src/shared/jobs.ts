import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { z } from 'zod';

export const mediaQueue = 'media';
export const jobPayload = z.discriminatedUnion('name', [
  z.strictObject({ name: z.literal('process'), data: z.strictObject({ assetId: z.uuid() }) }),
  z.strictObject({ name: z.literal('reconcile'), data: z.strictObject({}) }),
  z.strictObject({ name: z.literal('gc'), data: z.strictObject({}) }),
]);

const jobOptions = {
  attempts: 4,
  backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: true,
  removeOnFail: true,
};

export function createMediaJobs(redisUrl: string, onError: (error: Error) => void) {
  const redis = new Redis(redisUrl, { maxRetriesPerRequest: 1, commandTimeout: 3000 });
  const queue = new Queue(mediaQueue, { connection: redis });
  queue.on('error', onError);
  redis.on('error', onError);

  return {
    enqueue: (assetId: string) => queue.add('process', { assetId }, { ...jobOptions, jobId: assetId }),
    async schedule() {
      await queue.upsertJobScheduler('media-reconcile', { every: 60_000 }, {
        name: 'reconcile', data: {}, opts: jobOptions,
      });
      await queue.upsertJobScheduler('media-gc', { pattern: '0 0 0 * * *', tz: 'UTC' }, {
        name: 'gc', data: {}, opts: jobOptions,
      });
    },
    async check() {
      if (redis.status !== 'ready' || await redis.ping() !== 'PONG') throw new Error('Media queue unavailable');
    },
    async close() {
      try {
        await queue.close();
      } finally {
        redis.disconnect();
      }
    },
  };
}
