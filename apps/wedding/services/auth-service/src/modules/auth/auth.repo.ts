import type { PrismaClient } from '@/generated/prisma/client';
import type { WeddingRecovery } from './customer-recovery';

export function createAuthRepo(prisma: PrismaClient, recovery: Pick<WeddingRecovery, 'revoke'>) {
  return {
    async findCredentials(email: string) {
      return prisma.user.findUnique({
        where: { email },
        select: {
          id: true, email: true, role: true, deletedAt: true, version: true, passwordHash: true,
          passwordSetupPending: true, mustChangePassword: true, temporaryPasswordExpiresAt: true,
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
    async changeCustomerPassword(id: string, version: number, previousHash: string, passwordHash: string, required: boolean) {
      return prisma.$transaction(async tx => {
        const updated = await tx.user.updateMany({
          where: { id, version, passwordHash: previousHash, role: 'CUSTOMER', deletedAt: null, passwordSetupPending: false, mustChangePassword: required, ...(required ? { temporaryPasswordExpiresAt: { gt: new Date() } } : {}) },
          data: { passwordHash, mustChangePassword: false, temporaryPasswordExpiresAt: null, password_updated_at: new Date(), version: { increment: 1 } },
        });
        if (updated.count !== 1) return false;
        await recovery.revoke(tx, id);
        return true;
      });
    },
    async findActiveUser(id: string, version: number) {
      return prisma.user.findUnique({
        where: { id, version, deletedAt: null, passwordSetupPending: false, OR: [{ mustChangePassword: false }, { temporaryPasswordExpiresAt: { gt: new Date() } }] },
        select: { id: true, email: true, role: true, mustChangePassword: true },
      });
    },
  };
}
