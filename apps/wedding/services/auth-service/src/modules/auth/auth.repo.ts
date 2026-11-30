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
    async changeAdminPassword(id: string, version: number, previousHash: string, passwordHash: string) {
      const updated = await prisma.user.updateMany({
        where: { id, version, passwordHash: previousHash, role: 'ADMIN', deletedAt: null },
        data: { passwordHash, version: { increment: 1 } },
      });
      return updated.count === 1;
    },
    async findActiveUser(id: string, version: number) {
      return prisma.user.findUnique({
        where: { id, version, deletedAt: null },
        select: { id: true, email: true, role: true },
      });
    },
  };
}
