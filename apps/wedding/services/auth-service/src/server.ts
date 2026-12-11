import { z } from 'zod';
import { createApp } from '@/app';
import { createAuthRepo, createAuthUseCases, createSessionStore } from '@/modules/auth';
import { createUsersRepo, createUsersUseCases } from '@/modules/users';
import { createPrisma } from '@/shared/prisma';
import { createRedis } from '@/shared/redis';
import { createPostgresSessionStore, startAuthStateCleanup } from '@/modules/auth/auth.postgres-session';
import { createWeddingRecovery, createWeddingNotificationWorker } from '@/modules/auth/customer-recovery';
import { createWeddingNotificationRelay } from '@/modules/auth/notification-relay';

const config = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  AUTH_STATE_BACKEND: z.enum(['redis', 'postgres']).default('redis'),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }).default('redis://redis:6379'),
  TRUST_INGRESS_REAL_IP: z.enum(['true', 'false']).default('false'),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(1).max(604800).default(86400),
  ORDER_STATUS_SYNC_TOKEN:z.string().min(32).max(128).regex(/^[A-Za-z0-9_-]+$/).optional(),
  ORDER_SERVICE_URL:z.url({protocol:/^https?$/}).default('http://wedding-backend:4002'),
  INVITATION_SERVICE_URL:z.url({protocol:/^https?$/}).default('http://wedding-backend:4003'),
  APP_ORIGIN: z.url().default('https://wedding.mumix.biz.id'),
}).parse(process.env);

const prisma = createPrisma(config.DATABASE_URL);
const redis = config.AUTH_STATE_BACKEND === 'redis' ? createRedis(config.REDIS_URL) : undefined;
const sessions = redis ? createSessionStore(redis, config.SESSION_TTL_SECONDS) : createPostgresSessionStore(prisma, config.SESSION_TTL_SECONDS);
const recovery = createWeddingRecovery(prisma, () => config.APP_ORIGIN);
const app = createApp({
  trustProxy: config.TRUST_INGRESS_REAL_IP === 'true',
  async checkReadiness() {
    await prisma.$queryRaw`SELECT 1`;
    if (redis) await redis.ping();
    else await Promise.all([
      prisma.$queryRaw`SELECT 1 FROM wedding_auth_sessions LIMIT 1`,
      prisma.$queryRaw`SELECT 1 FROM wedding_auth_login_windows LIMIT 1`,
    ]);
  },
  auth: createAuthUseCases(createAuthRepo(prisma, recovery), sessions),
  users: createUsersUseCases(createUsersRepo(prisma, recovery)),
  recovery,
});
const stopRecovery = recovery.startWorker();
const notificationRelay=config.ORDER_STATUS_SYNC_TOKEN?createWeddingNotificationRelay(prisma,config.ORDER_STATUS_SYNC_TOKEN,config.ORDER_SERVICE_URL,config.INVITATION_SERVICE_URL):undefined;
notificationRelay?.register(app);
const stopNotification=createWeddingNotificationWorker(prisma,notificationRelay?.validateJob??(async job=>typeof job.kind==='string'&&!job.kind.startsWith('invitation.'))).startWorker();

redis?.on('error', () => app.log.warn('Redis connection error'));
const stopStateCleanup = redis ? undefined : startAuthStateCleanup(prisma, () => app.log.warn('Auth state cleanup will retry'));

app.addHook('onClose', async () => {
  await stopNotification();
  await stopRecovery();
  await stopStateCleanup?.();
  redis?.disconnect();
  await prisma.$disconnect();
});

let closing = false;

async function stop() {
  if (closing) return;
  closing = true;

  try {
    await app.close();
  } catch (error) {
    app.log.error({ err: error }, 'Shutdown failed');
    process.exitCode = 1;
  }
}

process.once('SIGTERM', () => void stop());
process.once('SIGINT', () => void stop());

void app.listen({ host: '0.0.0.0', port: config.PORT }).catch(async (error: unknown) => {
  if (closing) return;
  app.log.error({ err: error }, 'Startup failed');
  process.exitCode = 1;
  await stop();
});
