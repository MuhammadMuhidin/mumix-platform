import type { OrderStatus } from '@/generated/prisma/client';
import type { createAuthClient } from '@/shared/auth-client';
import { ApiError } from '@/shared/http';
import type { createOrdersRepo } from './orders.repo';

export function createOrdersUseCases(
  orders: ReturnType<typeof createOrdersRepo>,
  accounts: Pick<ReturnType<typeof createAuthClient>, 'listCustomers'>,
  themeIds: ReadonlySet<string>,
) {
  return {
    async assign(customerId: string, themeId: string, authorization: string, requestId: string) {
      if (!themeIds.has(themeId)) throw new ApiError(400, 'INVALID_THEME', 'Unknown or retired theme');
      const customers = await accounts.listCustomers(authorization, requestId);
      if (!customers.some((customer) => customer.id === customerId && customer.deletedAt === null)) {
        throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'Active customer account was not found');
      }
      return orders.assign(customerId, themeId);
    },
    async transition(id: string, expectedVersion: number, status: Exclude<OrderStatus, 'ASSIGNED'>) {
      const order = await orders.transition(id, expectedVersion, status);
      if (!order) throw new ApiError(409, 'ORDER_CONFLICT', 'Order state or version does not match');
      return order;
    },
    async readInternal(id: string) {
      const order = await orders.find(id);
      if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order was not found');
      return order;
    },
    async listThemes() {
      const [themes, counts] = await Promise.all([orders.listThemeAvailability(), orders.themeUsage()]);
      return themes.filter((theme) => themeIds.has(theme.themeId)).map((theme) => ({
        ...theme,
        draftCount: counts.find((item) => item.themeId === theme.themeId && item.status === 'ASSIGNED')?._count._all ?? 0,
        liveCount: counts.find((item) => item.themeId === theme.themeId && item.status === 'LIVE')?._count._all ?? 0,
      }));
    },
    async changeTheme(themeId: string, expectedVersion: number, active: boolean) {
      if (!themeIds.has(themeId)) throw new ApiError(404, 'THEME_NOT_FOUND', 'Theme is not registered');
      return orders.updateThemeAvailability(themeId, expectedVersion, active);
    },
    pending: orders.pending,
    list: orders.list,
    history: orders.history,
    async monitoring(authorization: string, requestId: string) {
      const [customers, records] = await Promise.all([
        accounts.listCustomers(authorization, requestId),
        orders.monitoring(),
      ]);
      return {
        customers: customers.map(({ id, email, deletedAt }) => ({ id, email, active: deletedAt === null })),
        activeOrders: records.filter(({ status }) => status !== 'EXPIRED'),
        expiredOrders: records.filter(({ status }) => status === 'EXPIRED'),
        invitationStatuses: records.map(({ id, status }) => ({ orderId: id, status })),
      };
    },
  };
}
