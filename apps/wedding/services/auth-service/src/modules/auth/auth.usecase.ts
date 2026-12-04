import { randomBytes } from 'node:crypto';
import { hash, verify } from 'argon2';
import { ApiError } from '@/shared/http';
import type { createAuthRepo } from './auth.repo';
import { begin, finish, logoutClaims, ssoRequired } from './admin-sso';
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
      if (!user || !matches || user.deletedAt !== null || (user.mustChangePassword && (!user.temporaryPasswordExpiresAt || user.temporaryPasswordExpiresAt <= new Date()))) throw invalidCredentials();

      if (user.role === 'ADMIN' && (ssoRequired() || user.adminSsoBinding)) throw invalidCredentials();
      const { id, role, version } = user;
      const session = await sessions.create(id, version);
      return { user: { id, email: user.email, role }, ...session };
    },
    async beginSso(fresh: boolean) { return begin(fresh); },
    async finishSso(url: string, transaction: string) {
      const identity = await finish(url, transaction);
      const user = await repo.findBoundAdmin(identity.issuer, identity.subject);
      if (!user) throw invalidCredentials();
      const session = await sessions.create(user.id, user.version, identity.sid);
      return {user: {id: user.id, email: user.email, role: user.role}, ...session};
    },
    async logoutSso(token: string) { await sessions.revokeSso(await logoutClaims(token)); },
    async authenticate(sessionToken: string | undefined, allowPasswordChange = false) {
      const unauthorized = new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
      if (!sessionToken) throw unauthorized;

      const session = await sessions.find(sessionToken);
      if (!session) throw unauthorized;

      // Password resets and deactivation update the version in the same database write.
      const user = await repo.findActiveUser(session.userId, session.version);
      if (!user) throw unauthorized;
      if (user.role === 'ADMIN' && (ssoRequired() || user.adminSsoBinding) && (!session.ssoSid || !user.adminSsoBinding || process.env.ADMIN_SSO_ENABLED !== '1')) throw unauthorized;
      if (session.ssoSid && user.role !== 'ADMIN') throw unauthorized;
      if (user.mustChangePassword && !allowPasswordChange) throw new ApiError(403, 'FORBIDDEN', 'Password change required');
      const { id, email, role, mustChangePassword } = user;
      return allowPasswordChange ? { id, email, role, mustChangePassword } : { id, email, role };
    },
    async changeAdminPassword(sessionToken: string | undefined, current: string, password: string, ip: string) {
      const unauthorized = new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
      if (!sessionToken) throw unauthorized;
      const session = await sessions.find(sessionToken);
      if (!session) throw unauthorized;
      const user = await repo.findActiveUser(session.userId, session.version);
      if (!user) throw unauthorized;
      if (user.role !== 'ADMIN' || session.ssoSid || ssoRequired() || user.adminSsoBinding) throw new ApiError(403, 'FORBIDDEN', 'Local admin password change unavailable');
      const allowed = await sessions.allowLogin('password-change:' + ip, 'password-change:' + user.email)
        .catch(() => { throw new ApiError(503, 'RATE_LIMITER_UNAVAILABLE', 'Password change temporarily unavailable'); });
      if (!allowed) throw new ApiError(429, 'RATE_LIMITED', 'Too many attempts');
      const invalid = new ApiError(400, 'INVALID_PASSWORD_CHANGE', 'Invalid password change');
      if (current.length < 1 || current.length > 128 || password.length < 15 || password.length > 128 || password === current) throw invalid;
      const credentials = await repo.findCredentials(user.email);
      if (!credentials || credentials.id !== user.id || credentials.role !== 'ADMIN' ||
          credentials.deletedAt !== null || credentials.version !== session.version ||
          !(await verify(credentials.passwordHash, current))) throw invalid;
      const nextHash = await hash(password);
      if (!(await sessions.find(sessionToken)) || !await repo.changeAdminPassword(user.id, session.version, credentials.passwordHash, nextHash)) throw invalid;
      // All old Redis tokens become unusable through the incremented account version.
      const fresh = await sessions.create(user.id, session.version + 1);
      return { user: { id: user.id, email: user.email, role: user.role }, ...fresh };
    },
    async changeCustomerPassword(sessionToken: string | undefined, current: string, password: string, ip: string) {
      const unauthorized = new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
      if (!sessionToken) throw unauthorized;
      const session = await sessions.find(sessionToken);
      if (!session) throw unauthorized;
      const user = await repo.findActiveUser(session.userId, session.version);
      if (!user) throw unauthorized;
      if (user.role !== 'CUSTOMER') throw new ApiError(403, 'FORBIDDEN', 'Customer access is required');
      const allowed = await sessions.allowLogin('password-change:' + ip, 'password-change:' + user.email)
        .catch(() => { throw new ApiError(503, 'RATE_LIMITER_UNAVAILABLE', 'Password change temporarily unavailable'); });
      if (!allowed) throw new ApiError(429, 'RATE_LIMITED', 'Too many attempts');
      const invalid = new ApiError(400, 'INVALID_PASSWORD_CHANGE', 'Invalid password change');
      if (current.length > 128 || password.length < 15 || password.length > 128) throw invalid;
      const credentials = await repo.findCredentials(user.email);
      if (!credentials || credentials.id !== user.id || credentials.role !== 'CUSTOMER' ||
          credentials.deletedAt !== null || credentials.version !== session.version ||
          credentials.mustChangePassword !== user.mustChangePassword ||
          await verify(credentials.passwordHash, password) ||
          (!user.mustChangePassword && !await verify(credentials.passwordHash, current))) throw invalid;
      const nextHash = await hash(password);
      if (!(await sessions.find(sessionToken)) || !await repo.changeCustomerPassword(user.id, session.version, credentials.passwordHash, nextHash, user.mustChangePassword)) throw invalid;
      const fresh = await sessions.create(user.id, session.version + 1);
      return { user: { id: user.id, email: user.email, role: user.role }, ...fresh };
    },
    async logout(sessionToken: string | undefined) {
      if (sessionToken) await sessions.revoke(sessionToken);
    },
    allowLogin: sessions.allowLogin,
  };
}
