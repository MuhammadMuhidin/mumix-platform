import { z } from 'zod';
import { createApp } from '@/app';
import { createAuthRepo, createAuthUseCases } from '@/modules/auth';
import { createUsersRepo, createUsersUseCases } from '@/modules/users';
import { createPrisma } from '@/shared/prisma';
import { createPostgresSessionStore, startAuthStateCleanup } from '@/modules/auth/auth.postgres-session';
import { createWeddingRecovery, createWeddingNotificationWorker } from '@/modules/auth/customer-recovery';
import { createWeddingNotificationRelay } from '@/modules/auth/notification-relay';

// Construct one independently configured domain; the caller owns its listener and signals.
export function createAuthRuntime(env: NodeJS.ProcessEnv = process.env) {
  const config = z.object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4001),
    DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
    TRUST_INGRESS_REAL_IP: z.enum(['true', 'false']).default('false'),
    SESSION_TTL_SECONDS: z.coerce.number().int().min(1).max(604800).default(86400),
    ORDER_STATUS_SYNC_TOKEN:z.string().min(32).max(128).regex(/^[A-Za-z0-9_-]+$/).optional(),
    ORDER_SERVICE_URL:z.url({protocol:/^https?$/}).default('http://127.0.0.1:4002'),
    INVITATION_SERVICE_URL:z.url({protocol:/^https?$/}).default('http://127.0.0.1:4003'),
    APP_ORIGIN: z.url().default('https://wedding.mumix.biz.id'),
  }).parse(env);

  const prisma = createPrisma(config.DATABASE_URL);
  const sessions = createPostgresSessionStore(prisma, config.SESSION_TTL_SECONDS);
  const recovery = createWeddingRecovery(prisma, () => config.APP_ORIGIN, env);
  const app = createApp({
    trustProxy: config.TRUST_INGRESS_REAL_IP === 'true',
    async checkReadiness() {
      await prisma.$queryRaw`SELECT 1`;
      await Promise.all([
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
  const stopNotification=createWeddingNotificationWorker(prisma,notificationRelay?.validateJob??(async job=>typeof job.kind==='string'&&!job.kind.startsWith('invitation.')),env).startWorker();

  const stopStateCleanup = startAuthStateCleanup(prisma, () => app.log.warn('Auth state cleanup will retry'));

  app.addHook('onClose', async () => {
    await stopNotification();
    await stopRecovery();
    await stopStateCleanup();
    await prisma.$disconnect();
  });
  return { app, port: config.PORT };
}
