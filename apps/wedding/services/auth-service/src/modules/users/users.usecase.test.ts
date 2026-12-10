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
  const updateCustomer = vi.fn(async (_id: string, _version: number, deletedAt: Date | null) => [{
    ...customer, version: 2, deletedAt,
  }]);
  const users = createUsersUseCases({ createCustomer, updateCustomer, listCustomers: vi.fn(), listRecovery: vi.fn(), sendRecovery: vi.fn(), changeEmail: vi.fn() });
  return { users, createCustomer, updateCustomer };
}

describe('users use cases', () => {
  it('exposes public state only after provisioning', async () => {
    const { users, createCustomer } = setup();
    const result = await users.create(customer.email);
    expect(result).toEqual({
      id: customer.id, email: customer.email, role: 'CUSTOMER', active: true, version: 1,
    });
    expect(createCustomer).toHaveBeenCalledWith(customer.email);
  });

  it('passes the expected version to deactivation and returns a conflict without a match', async () => {
    const { users, updateCustomer } = setup();
    await expect(users.deactivate(customer.id, 1)).resolves.toMatchObject({ version: 2, active: false });
    expect(updateCustomer).toHaveBeenCalledWith(customer.id, 1, expect.any(Date));
    updateCustomer.mockResolvedValueOnce([]);
    await expect(users.deactivate(customer.id, 1)).rejects.toMatchObject({
      statusCode: 409, code: 'USER_UPDATE_CONFLICT',
    });
  });
});
