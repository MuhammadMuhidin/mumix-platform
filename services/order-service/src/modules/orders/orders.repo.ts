import type { OrderStatus, Prisma, PrismaClient } from '@/generated/prisma/client';
import { ApiError } from '@/shared/http';

const newestFirst = [{ createdAt: 'desc' }, { id: 'desc' }] satisfies Prisma.OrderOrderByWithRelationInput[];

export function createOrdersRepo(prisma: Pick<PrismaClient, 'order' | 'themeAvailability' | '$transaction'>) {
  return {
    assign(customerId: string, themeId: string) {
      // SHARE lock prevents a concurrent deactivation until this order is committed.
      return prisma.$transaction(async (tx) => {
        const [theme] = await tx.$queryRaw<{ active: boolean }[]>`
          SELECT "active" FROM "ThemeAvailability" WHERE "themeId" = ${themeId} FOR SHARE
        `;
        if (!theme) throw new ApiError(400, 'INVALID_THEME', 'Theme is not registered');
        if (!theme.active) throw new ApiError(409, 'THEME_INACTIVE', 'Theme is not available for new orders');
        return tx.order.create({ data: { customerId, themeId } });
      });
    },
    listThemeAvailability() {
      return prisma.themeAvailability.findMany({ orderBy: { themeId: 'asc' } });
    },
    themeUsage() {
      return prisma.order.groupBy({
        by: ['themeId', 'status'],
        where: { status: { in: ['ASSIGNED', 'LIVE'] } },
        _count: { _all: true },
      });
    },
    updateThemeAvailability(themeId: string, expectedVersion: number, active: boolean) {
      return prisma.$transaction(async (tx) => {
        // FOR UPDATE serializes status changes with new assignments.
        const [current] = await tx.$queryRaw<{ version: number; active: boolean }[]>`
          SELECT "version", "active" FROM "ThemeAvailability" WHERE "themeId" = ${themeId} FOR UPDATE
        `;
        if (!current) throw new ApiError(404, 'THEME_NOT_FOUND', 'Theme does not exist');
        if (current.version !== expectedVersion || current.active === active) {
          throw new ApiError(409, 'THEME_CONFLICT', 'Theme status has changed; reload and retry');
        }
        if (!active) {
          const inUse = await tx.order.count({
            where: { themeId, status: { in: ['ASSIGNED', 'LIVE'] } },
          });
          if (inUse > 0) {
            throw new ApiError(409, 'THEME_IN_USE', 'Theme has draft or live orders and cannot be disabled');
          }
        }
        const [updated] = await tx.themeAvailability.updateManyAndReturn({
          where: { themeId, version: expectedVersion },
          data: { active, version: { increment: 1 } },
        });
        if (!updated) throw new ApiError(409, 'THEME_CONFLICT', 'Theme status has changed');
        return updated;
      });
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
