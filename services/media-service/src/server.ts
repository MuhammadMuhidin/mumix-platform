import { z } from 'zod';
import { createApp } from '@/app';
import { createMediaUseCases, registerMediaRoutes } from '@/modules/media';
import { validateUpload } from '@/shared/codecs';
import { createOrderGuard } from '@/shared/order-client';
import { createRuntime, startServer } from '@/shared/runtime';

const orderUrl = z.url({ protocol: /^https?$/ }).default('http://order-service:4002').parse(process.env.ORDER_SERVICE_URL);
const { config, prisma, storage, repo, jobs: createJobs, check } = createRuntime(4004);
const app = createApp(check);
const jobs = createJobs(app);

const deliveryToken = z.string().min(32).max(128).regex(/^[A-Za-z0-9_-]+$/).optional()
  .parse(process.env.MEDIA_DELIVERY_TOKEN || undefined);
registerMediaRoutes(app, createMediaUseCases(repo, storage, createOrderGuard(orderUrl), validateUpload), jobs.enqueue, deliveryToken);

app.addHook('onClose', async () => {
  storage.close();
  await Promise.all([jobs.close(), prisma.$disconnect()]);
});

startServer(app, config.PORT, async () => { await storage.checkBucket(); });
