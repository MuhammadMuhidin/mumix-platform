import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

export function createPrisma(databaseUrl: string) {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: databaseUrl,
      max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 1000,
      query_timeout: 1500,
    }),
  });
}
