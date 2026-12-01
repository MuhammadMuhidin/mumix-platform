import { randomBytes } from 'node:crypto';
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
    change: { deletedAt: Date | null } | { passwordHash: string },
  ) {
    const [updated] = await repo.updateCustomer(id, expectedVersion, change);
    if (!updated) {
      throw new ApiError(409, 'USER_UPDATE_CONFLICT', 'Customer state or version has changed');
    }
    return toUser(updated);
  }

  return {
    list: repo.listCustomers,
    activate(id: string, expectedVersion: number) {
      return updateCustomer(id, expectedVersion, { deletedAt: null });
    },
    async create(email: string) {
      const credential = randomBytes(32).toString('hex');
      const user = await repo.createCustomer(email, await hash(credential));
      if (!user) throw new ApiError(409, 'EMAIL_IN_USE', 'Email is already in use');
      return { ...toUser(user), credential };
    },
    deactivate(id: string, expectedVersion: number) {
      return updateCustomer(id, expectedVersion, { deletedAt: new Date() });
    },
    async resetPassword(id: string, expectedVersion: number) {
      const credential = randomBytes(32).toString('hex');
      const result = await updateCustomer(id, expectedVersion, { passwordHash: await hash(credential) });
      return { ...result, credential };
    },
  };
}
