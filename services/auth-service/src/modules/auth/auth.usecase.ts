import { randomBytes } from 'node:crypto';
import { hash, verify } from 'argon2';
import { ApiError } from '@/shared/http';
import type { createAuthRepo } from './auth.repo';
import type { createSessionStore } from './auth.session';

type AuthRepo = ReturnType<typeof createAuthRepo>;
type SessionStore = ReturnType<typeof createSessionStore>;
let dummyPasswordHash: Promise<string> | undefined;

function invalidCredentials() {
  return new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
}

export function createAuthUseCases(repo: AuthRepo, sessions: SessionStore) {
  return {
    async login(email: string, password: string, honeypot: string) {
      if (honeypot) throw invalidCredentials();

      const user = await repo.findCredentials(email);
      const passwordHash = user?.passwordHash ?? await (dummyPasswordHash ??= hash(randomBytes(32)));
      const matches = await verify(passwordHash, password);
      if (!user || !matches || user.deletedAt !== null) throw invalidCredentials();

      const { id, role, version } = user;
      const session = await sessions.create(id, version);
      return { user: { id, email: user.email, role }, ...session };
    },
    async authenticate(sessionToken: string | undefined) {
      const unauthorized = new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
      if (!sessionToken) throw unauthorized;

      const session = await sessions.find(sessionToken);
      if (!session) throw unauthorized;

      // Password resets and deactivation update the version in the same database write.
      const user = await repo.findActiveUser(session.userId, session.version);
      if (!user) throw unauthorized;
      return user;
    },
    async logout(sessionToken: string | undefined) {
      if (sessionToken) await sessions.revoke(sessionToken);
    },
    allowLogin: sessions.allowLogin,
  };
}
