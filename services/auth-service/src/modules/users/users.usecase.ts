import { hash } from 'argon2';
import { ApiError } from '@/shared/http';
import type { createUsersRepo } from './users.repo';

type UsersRepo = ReturnType<typeof createUsersRepo>;
type User = NonNullable<Awaited<ReturnType<UsersRepo['createCustomer']>>>;

function toUser(user: User) {
  const { deletedAt, ...fields } = user;
  return { ...fields, active: deletedAt === null };
}

export function createUsersUseCases(repo: UsersRepo) {
  async function updateCustomer(
    id: string,
    expectedVersion: number,
    change: { deletedAt: Date } | { passwordHash: string },
  ) {
    const [updated] = await repo.updateCustomer(id, expectedVersion, change);
    if (!updated) {
      throw new ApiError(409, 'USER_UPDATE_CONFLICT', 'No active customer matches the expected version');
    }
    return toUser(updated);
  }

  return {
    async create(email: string, password: string) {
      const user = await repo.createCustomer(email, await hash(password));
      if (!user) throw new ApiError(409, 'EMAIL_IN_USE', 'Email is already in use');
      return toUser(user);
    },
    deactivate(id: string, expectedVersion: number) {
      return updateCustomer(id, expectedVersion, { deletedAt: new Date() });
    },
    async resetPassword(id: string, expectedVersion: number, password: string) {
      return updateCustomer(id, expectedVersion, { passwordHash: await hash(password) });
    },
  };
}
