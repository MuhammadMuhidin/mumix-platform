import type { OrderStatus, Prisma, PrismaClient } from '@/generated/prisma/client';

const newestFirst = [{ createdAt: 'desc' }, { id: 'desc' }] satisfies Prisma.OrderOrderByWithRelationInput[];

export function createOrdersRepo(prisma: Pick<PrismaClient, 'order' | '$transaction'>) {
  return {
    assign(customerId: string, themeId: string) {
      return prisma.order.create({ data: { customerId, themeId } });
    },
    find(id: string) {
      return prisma.order.findUnique({ where: { id } });
    },
    pending() {
      return prisma.order.findMany({ where: { status: 'ASSIGNED' }, orderBy: newestFirst });
    },
    list(customerId: string) {
      return prisma.order.findMany({ where: { customerId }, orderBy: newestFirst });
    },
    history(customerId: string) {
      return prisma.order.findMany({
        where: { customerId, status: 'EXPIRED' },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      });
    },
    monitoring() {
      return prisma.order.findMany({ orderBy: newestFirst });
    },
    transition(id: string, expectedVersion: number, status: Exclude<OrderStatus, 'ASSIGNED'>) {
      return prisma.$transaction(async (tx) => {
        const [order] = await tx.order.updateManyAndReturn({
          where: { id, version: expectedVersion, status: status === 'LIVE' ? 'ASSIGNED' : 'LIVE' },
          data: { status, version: { increment: 1 } },
        });
        return order;
      });
    },
  };
}
