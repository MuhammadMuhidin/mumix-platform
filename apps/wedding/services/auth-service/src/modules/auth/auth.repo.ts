import type { PrismaClient } from '@/generated/prisma/client';

export function createAuthRepo(prisma: PrismaClient) {
  return {
    async findCredentials(email: string) {
      return prisma.user.findUnique({
        where: { email },
        select: {
          id: true, email: true, role: true, deletedAt: true, version: true, passwordHash: true,
        },
      });
    },
    async findActiveUser(id: string, version: number) {
      return prisma.user.findUnique({
        where: { id, version, deletedAt: null },
        select: { id: true, email: true, role: true },
      });
    },
  };
}
