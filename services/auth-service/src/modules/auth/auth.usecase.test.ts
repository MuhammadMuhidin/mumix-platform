import { hash } from 'argon2';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createAuthUseCases } from './auth.usecase';

const userId = 'a4332d16-3396-46cf-81dc-7d56b1f302aa';
const email = 'user@example.com';
const password = 'a valid test password';
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hash(password);
});

function setup() {
  const user = { id: userId, email, role: 'CUSTOMER' } as const;
  const repo = {
    findCredentials: vi.fn(async () => ({ ...user, deletedAt: null as Date | null, version: 2, passwordHash })),
    findActiveUser: vi.fn(async () => user as typeof user | null),
  };
  const sessions = {
    create: vi.fn(async () => ({ sessionToken: 'token', expiresIn: 90 })),
    find: vi.fn(async () => ({ userId, version: 2 })),
    allowLogin: vi.fn(async () => true),
    revoke: vi.fn(async (_token: string) => undefined),
  };
  return { auth: createAuthUseCases(repo, sessions), repo, sessions, user };
}

describe('auth use cases', () => {
  it('verifies Argon2 and creates a session bound to the account version', async () => {
    const { auth, sessions, user } = setup();
    await expect(auth.login(email, password, '')).resolves.toEqual({
      user, sessionToken: 'token', expiresIn: 90,
    });
    expect(sessions.create).toHaveBeenCalledWith(userId, 2);
  });

  it('rejects wrong passwords, inactive accounts and a filled honeypot', async () => {
    const { auth, repo, sessions } = setup();
    await expect(auth.login(email, 'wrong', '')).rejects.toMatchObject({ statusCode: 401 });
    repo.findCredentials.mockResolvedValue({ ...(await repo.findCredentials()), deletedAt: new Date() });
    await expect(auth.login(email, password, '')).rejects.toMatchObject({ statusCode: 401 });
    repo.findCredentials.mockClear();
    await expect(auth.login(email, password, 'bot')).rejects.toMatchObject({ statusCode: 401 });
    expect(repo.findCredentials).not.toHaveBeenCalled();
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('revokes the exact session on logout', async () => {
    const { auth, sessions } = setup();
    await auth.logout('token');
    expect(sessions.revoke).toHaveBeenCalledWith('token');
    await auth.logout(undefined);
    expect(sessions.revoke).toHaveBeenCalledTimes(1);
  });

  it('rejects a Redis session whose account version is no longer active', async () => {
    const { auth, repo, user } = setup();
    await expect(auth.authenticate('token')).resolves.toEqual(user);
    expect(repo.findActiveUser).toHaveBeenCalledWith(userId, 2);
    repo.findActiveUser.mockResolvedValueOnce(null);
    await expect(auth.authenticate('token')).rejects.toMatchObject({ statusCode: 401 });
  });
});
