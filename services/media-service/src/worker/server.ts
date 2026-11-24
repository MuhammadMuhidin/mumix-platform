import { createApp } from '@/app';
import { createRuntime, startServer } from '@/shared/runtime';
import { createMediaWorker } from './media';

const { config, prisma, storage, repo, jobs: createJobs, check } = createRuntime(4005);
const app = createApp(async () => {
  if (!worker.isReady()) throw new Error('Media worker unavailable');
  await Promise.all([check(), jobs.check()]);
});
const jobs = createJobs(app);
const worker = createMediaWorker(config.REDIS_URL, repo, storage, jobs.enqueue, app.log);

app.addHook('onClose', async () => {
  try {
    await worker.close();
  } finally {
    storage.close();
    await Promise.all([jobs.close(), prisma.$disconnect()]);
  }
});

startServer(app, config.PORT, async () => {
  await storage.checkBucket().then(() => undefined);
  await jobs.schedule();
});
