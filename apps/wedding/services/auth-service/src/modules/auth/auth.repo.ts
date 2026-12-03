import type { PrismaClient } from '@/generated/prisma/client';

export function createAuthRepo(prisma: PrismaClient) {
  return {
    async findCredentials(email: string) {
      return prisma.user.findUnique({
        where: { email },
        select: {
          id: true, email: true, role: true, deletedAt: true, version: true, passwordHash: true, mustChangePassword: true, temporaryPasswordExpiresAt: true, adminSsoBinding: { select: { issuer: true, subject: true } },
        },
      });
    },
    async findBoundAdmin(issuer: string, subject: string) {
      return prisma.user.findFirst({
        where: { role: 'ADMIN', deletedAt: null, mustChangePassword: false, adminSsoBinding: { is: { issuer, subject } } },
        select: { id: true, email: true, role: true, version: true },
      });
    },
    async changeAdminPassword(id: string, version: number, previousHash: string, passwordHash: string) {
      const updated = await prisma.user.updateMany({
        where: { id, version, passwordHash: previousHash, role: 'ADMIN', deletedAt: null, adminSsoBinding: { is: null } },
        data: { passwordHash, version: { increment: 1 } },
      });
      return updated.count === 1;
    },
    async changeCustomerPassword(id: string, version: number, previousHash: string, passwordHash: string, required: boolean) {
      const updated = await prisma.user.updateMany({
        where: { id, version, passwordHash: previousHash, role: 'CUSTOMER', deletedAt: null, mustChangePassword: required, ...(required ? { temporaryPasswordExpiresAt: { gt: new Date() } } : {}) },
        data: { passwordHash, mustChangePassword: false, temporaryPasswordExpiresAt: null, version: { increment: 1 } },
      });
      return updated.count === 1;
    },
    async findActiveUser(id: string, version: number) {
      return prisma.user.findUnique({
        where: { id, version, deletedAt: null, OR: [{ mustChangePassword: false }, { temporaryPasswordExpiresAt: { gt: new Date() } }] },
        select: { id: true, email: true, role: true, mustChangePassword: true, adminSsoBinding: { select: { issuer: true, subject: true } } },
      });
    },
  };
}
