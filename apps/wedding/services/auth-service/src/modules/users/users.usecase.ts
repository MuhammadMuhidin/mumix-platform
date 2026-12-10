import { ApiError } from '@/shared/http';
import type { createUsersRepo } from './users.repo';

type UsersRepo = ReturnType<typeof createUsersRepo>;
type User = NonNullable<Awaited<ReturnType<UsersRepo['createCustomer']>>>;

function toUser(user: User) {
  const { deletedAt, ...fields } = user;
  return { ...fields, active: deletedAt === null };
}

export function createUsersUseCases(repo: UsersRepo) {
  async function updateCustomer(id: string, expectedVersion: number, deletedAt: Date | null) {
    const [updated] = await repo.updateCustomer(id, expectedVersion, deletedAt);
    if (!updated) {
      throw new ApiError(409, 'USER_UPDATE_CONFLICT', 'Customer state or version has changed');
    }
    return toUser(updated);
  }

  return {
    list: repo.listCustomers,
    listRecovery: repo.listRecovery,
    sendRecovery: repo.sendRecovery,
    changeEmail: repo.changeEmail,
    activate(id: string, expectedVersion: number) {
      return updateCustomer(id, expectedVersion, null);
    },
    async create(email: string) {
      const user = await repo.createCustomer(email);
      if (!user) throw new ApiError(409, 'EMAIL_IN_USE', 'Email is already in use');
      return toUser(user);
    },
    deactivate(id: string, expectedVersion: number) {
      return updateCustomer(id, expectedVersion, new Date());
    },
  };
}
