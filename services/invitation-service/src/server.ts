import { PrismaPg } from '@prisma/adapter-pg';
import { z } from 'zod';
import { createApp } from '@/app';
import { PrismaClient } from '@/generated/prisma/client';

const config = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4003),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
}).parse(process.env);

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: config.DATABASE_URL,
    connectionTimeoutMillis: 1000,
    query_timeout: 1500,
  }),
});
const app = createApp(async () => {
  await prisma.$queryRaw`SELECT 1`;
});

app.addHook('onClose', async () => {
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
