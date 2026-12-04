import { hash } from 'argon2';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createAuthUseCases } from './auth.usecase';
import type { createAuthRepo } from './auth.repo';

const userId = 'a4332d16-3396-46cf-81dc-7d56b1f302aa';
const email = 'user@example.com';
const password = 'a valid test password';
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hash(password);
});

function setup(role: 'ADMIN' | 'CUSTOMER' = 'CUSTOMER') {
  const user = { id: userId, email, role };
  type Repo = ReturnType<typeof createAuthRepo>;
  const repo = {
    findCredentials: vi.fn<Repo['findCredentials']>(async () => ({ ...user, deletedAt: null, version: 2, passwordHash, mustChangePassword: false, temporaryPasswordExpiresAt: null, adminSsoBinding: null })),
    changeAdminPassword: vi.fn<Repo['changeAdminPassword']>(async () => true),
    changeCustomerPassword: vi.fn<Repo['changeCustomerPassword']>(async () => true),
    findActiveUser: vi.fn<Repo['findActiveUser']>(async () => ({ ...user, mustChangePassword: false, adminSsoBinding: null })),
    findBoundAdmin: vi.fn<Repo['findBoundAdmin']>(async () => null),
  };
  const sessions = {
    create: vi.fn(async () => ({ sessionToken: 'token', expiresIn: 90 })),
    find: vi.fn(async () => ({ userId, version: 2 })),
    allowLogin: vi.fn(async () => true),
    revoke: vi.fn(async () => undefined),
    revokeSso: vi.fn(async () => undefined),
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
    const credentials = await repo.findCredentials(email);
    if (!credentials) throw new Error('Missing test account');
    repo.findCredentials.mockResolvedValue({ ...credentials, deletedAt: new Date() });
    await expect(auth.login(email, password, '')).rejects.toMatchObject({ statusCode: 401 });
    repo.findCredentials.mockClear();
    await expect(auth.login(email, password, 'bot')).rejects.toMatchObject({ statusCode: 401 });
    expect(repo.findCredentials).not.toHaveBeenCalled();
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('changes only admin credentials and binds fresh session to the incremented version', async () => {
    const { auth, repo, sessions } = setup('ADMIN');
    await expect(auth.changeAdminPassword('token', 'wrong', 'a new valid password', 'ip')).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.changeAdminPassword).not.toHaveBeenCalled();
    await auth.changeAdminPassword('token', password, 'a new valid password', 'ip');
    expect(repo.changeAdminPassword).toHaveBeenCalledWith(userId, 2, passwordHash, expect.any(String));
    expect(sessions.create).toHaveBeenCalledWith(userId, 3);
    repo.changeAdminPassword.mockResolvedValueOnce(false);
    await expect(auth.changeAdminPassword('token', password, 'another valid password', 'ip')).rejects.toMatchObject({ statusCode: 400 });
    expect(sessions.create).toHaveBeenCalledTimes(1);
  });
  it('denies customers the admin password endpoint', async () => {
    const { auth, repo } = setup();
    await expect(auth.changeAdminPassword('token', password, 'a new valid password', 'ip')).rejects.toMatchObject({ statusCode: 403 });
    expect(repo.changeAdminPassword).not.toHaveBeenCalled();
  });

  it('requires an authenticated restricted session and rejects reusing a temporary password', async () => {
    const { auth, repo, sessions, user } = setup();
    repo.findActiveUser.mockResolvedValue({...user, mustChangePassword: true, adminSsoBinding: null});
    const credentials = await repo.findCredentials(email);
    if (!credentials) throw new Error('Missing test account');
    repo.findCredentials.mockResolvedValue({...credentials, mustChangePassword:true, temporaryPasswordExpiresAt:new Date(Date.now()+60000)});
    await expect(auth.authenticate('token')).rejects.toMatchObject({statusCode:403});
    await expect(auth.authenticate('token',true)).resolves.toMatchObject({mustChangePassword:true});
    await expect(auth.changeCustomerPassword('token','',password,'ip')).rejects.toMatchObject({statusCode:400});
    await auth.changeCustomerPassword('token','','a new valid password','ip');
    expect(repo.changeCustomerPassword).toHaveBeenCalledWith(userId,2,passwordHash,expect.any(String),true);
    expect(sessions.create).toHaveBeenCalledWith(userId,3);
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
