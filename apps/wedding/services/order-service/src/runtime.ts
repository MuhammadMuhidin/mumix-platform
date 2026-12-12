import { PrismaPg } from '@prisma/adapter-pg';
import { z } from 'zod';
import { createApp } from '@/app';
import { PrismaClient } from '@/generated/prisma/client';
import { createOrdersRepo, createOrdersUseCases } from '@/modules/orders';
import { createAuthClient } from '@/shared/auth-client';
import { startNotificationRelay } from '@/shared/notification-relay';

// Construct one independently configured domain; the caller owns its listener and signals.
export function createOrderRuntime(env: NodeJS.ProcessEnv = process.env) {
  const config = z.object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4002),
    DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
    AUTH_SERVICE_URL: z.url({ protocol: /^https?$/ }).default('http://127.0.0.1:4001'),
    ORDER_STATUS_SYNC_TOKEN: z.preprocess(
      (value) => value === '' ? undefined : value,
      z.string().min(32).max(128).regex(/^[A-Za-z0-9_-]+$/).optional(),
    ),
  }).parse(env);

  const prisma = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: config.DATABASE_URL,
      max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 1000,
      query_timeout: 1500,
    }),
  });
  const auth = createAuthClient(config.AUTH_SERVICE_URL);
  const app = createApp({
    async checkReadiness() {
      await prisma.$queryRaw`SELECT 1`;
    },
    orders: createOrdersUseCases(createOrdersRepo(prisma), auth),
    auth,
    internalToken: config.ORDER_STATUS_SYNC_TOKEN,
  });

  const stopNotifications = config.ORDER_STATUS_SYNC_TOKEN ? startNotificationRelay({
    prisma, authUrl:config.AUTH_SERVICE_URL, token:config.ORDER_STATUS_SYNC_TOKEN,
    async resolve(job) {
      const order=await prisma.order.findUnique({where:{id:job.order_id},select:{customerId:true,status:true}});
      return order?.status==='ASSIGNED'?order.customerId:null;
    },
    reportFailure:()=>app.log.warn('Notification relay will retry'),
  }) : undefined;

  app.addHook('onClose', async () => {
    await stopNotifications?.();
    await prisma.$disconnect();
  });
  return { app, port: config.PORT };
}
