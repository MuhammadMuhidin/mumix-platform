import { PrismaPg } from '@prisma/adapter-pg';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PrismaClient } from '@/generated/prisma/client';
import { createMediaRepo } from '@/modules/media';
import { createMediaJobs } from '@/shared/jobs';
import { redisErrorCode } from '@/shared/redis-error';
import { createObjectStore } from '@/shared/storage';

export function createRuntime(defaultPort: number, env: NodeJS.ProcessEnv = process.env) {
  const config = z.object({
    PORT: z.coerce.number().int().min(1).max(65535).default(defaultPort),
    DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    MINIO_ENDPOINT: z.url({ protocol: /^https?$/ }),
    MINIO_ACCESS_KEY: z.string().min(1),
    MINIO_SECRET_KEY: z.string().min(1),
    MINIO_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/).default('wedding-media'),
  }).parse(env);

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: config.DATABASE_URL, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5000 }),
  });
  const storage = createObjectStore(config);

  return {
    config,
    prisma,
    storage,
    repo: createMediaRepo(prisma),
    jobs: (app: FastifyInstance) => createMediaJobs(config.REDIS_URL, (error) => {
      app.log.error({ errorName: error.name, errorCode: redisErrorCode(error) }, 'Media queue error');
    }),
    async check() {
      await Promise.all([prisma.mediaAsset.count({ where: { id: '00000000-0000-0000-0000-000000000000' } }), storage.checkBucket()]);
    },
  };
}

export function startServer(app: FastifyInstance, port: number, prepare: () => Promise<void>) {
  let closing = false;

  async function stop() {
    if (closing) return;
    closing = true;
    try {
      await app.close();
    } catch (error) {
      app.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Shutdown failed');
      process.exitCode = 1;
    }
  }

  process.once('SIGTERM', () => void stop());
  process.once('SIGINT', () => void stop());

  void prepare().then(async () => {
    if (!closing) await app.listen({ host: '0.0.0.0', port });
  }).catch(async (error: unknown) => {
    if (closing) return;
    app.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Startup failed');
    process.exitCode = 1;
    await stop();
  });
}
