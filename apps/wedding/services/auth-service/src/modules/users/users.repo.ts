import { Prisma, type PrismaClient } from '@/generated/prisma/client';

const userFields = {
  id: true, email: true, role: true, deletedAt: true, version: true,
} satisfies Prisma.UserSelect;

export function createUsersRepo(prisma: PrismaClient) {
  return {
    listCustomers() {
      return prisma.user.findMany({
        where: { role: 'CUSTOMER' }, orderBy: { email: 'asc' }, select: userFields,
      });
    },
    async createCustomer(email: string, passwordHash: string) {
      try {
        return await prisma.user.create({
          data: { email, passwordHash, role: 'CUSTOMER', mustChangePassword: true, temporaryPasswordExpiresAt: new Date(Date.now() + 86400000) },
          select: userFields,
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          return null;
        }
        throw error;
      }
    },
    async updateCustomer(id: string, expectedVersion: number, change: { deletedAt: Date | null } | { passwordHash: string }) {
      return prisma.user.updateManyAndReturn({
        where: { id, role: 'CUSTOMER', deletedAt: 'deletedAt' in change && change.deletedAt === null ? { not: null } : null, version: expectedVersion },
        data: { ...change, ...('passwordHash' in change ? { mustChangePassword: true, temporaryPasswordExpiresAt: new Date(Date.now() + 86400000) } : {}), version: { increment: 1 } },
        select: userFields,
      });
    },
  };
}
