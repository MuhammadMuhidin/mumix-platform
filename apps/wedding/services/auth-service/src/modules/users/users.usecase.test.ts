import { verify } from 'argon2';
import { describe, expect, it, vi } from 'vitest';
import type { createUsersRepo } from './users.repo';
import { createUsersUseCases } from './users.usecase';

const customer = {
  id: 'a4332d16-3396-46cf-81dc-7d56b1f302aa',
  email: 'customer@example.com',
  role: 'CUSTOMER',
  version: 1,
  deletedAt: null,
} as const;

function setup() {
  const createCustomer = vi.fn<ReturnType<typeof createUsersRepo>['createCustomer']>().mockResolvedValue(customer);
  const updateCustomer = vi.fn(async (
    _id: string,
    _version: number,
    change: { deletedAt: Date | null } | { passwordHash: string },
  ) => [{
    ...customer, version: 2, deletedAt: 'deletedAt' in change ? change.deletedAt : null,
  }]);
  return { users: createUsersUseCases({ createCustomer, updateCustomer, listCustomers: vi.fn() }), createCustomer, updateCustomer };
}

describe('users use cases', () => {
  it('hashes a new password and exposes public state only', async () => {
    const { users, createCustomer } = setup();
    const result = await users.create(customer.email);
    const password = result.credential;
    expect(password).toMatch(/^[0-9a-f]{64}$/);
    expect(result).toEqual({
      id: customer.id, email: customer.email, role: 'CUSTOMER', active: true, version: 1, credential: password,
    });
    const passwordHash = createCustomer.mock.calls[0]?.[1] ?? '';
    await expect(verify(passwordHash, password)).resolves.toBe(true);
  });

  it('passes the expected version to deactivation and returns a conflict without a match', async () => {
    const { users, updateCustomer } = setup();
    await expect(users.deactivate(customer.id, 1)).resolves.toMatchObject({ version: 2, active: false });
    expect(updateCustomer).toHaveBeenCalledWith(customer.id, 1, { deletedAt: expect.any(Date) });
    updateCustomer.mockResolvedValueOnce([]);
    await expect(users.deactivate(customer.id, 1)).rejects.toMatchObject({
      statusCode: 409, code: 'USER_UPDATE_CONFLICT',
    });
  });
});
