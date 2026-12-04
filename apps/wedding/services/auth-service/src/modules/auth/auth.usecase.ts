import { randomBytes } from 'node:crypto';
import { hash, verify } from 'argon2';
import { ApiError } from '@/shared/http';
import type { createAuthRepo } from './auth.repo';
import type { createSessionStore } from './auth.session';

import type { createAdminTotp } from './admin-totp';

type AuthRepo = ReturnType<typeof createAuthRepo>;
type SessionStore = ReturnType<typeof createSessionStore>;
let dummyPasswordHash: Promise<string> | undefined;

function invalidCredentials() {
  return new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
}

export function createAuthUseCases(repo: AuthRepo, sessions: SessionStore, totp: ReturnType<typeof createAdminTotp>) {
  return {
    async login(email: string, password: string, honeypot: string) {
      if (honeypot) throw invalidCredentials();

      const user = await repo.findCredentials(email);
      const passwordHash = user?.passwordHash ?? await (dummyPasswordHash ??= hash(randomBytes(32)));
      const matches = await verify(passwordHash, password);
      if (!user || !matches || user.deletedAt !== null || (user.mustChangePassword && (!user.temporaryPasswordExpiresAt || user.temporaryPasswordExpiresAt <= new Date()))) throw invalidCredentials();

      const { id, role, version } = user;
      if(role==='ADMIN'){const challenge=await totp.start(id,version);if(challenge)return challenge;}
      const session = await sessions.create(id, version);
      return { user: { id, email: user.email, role }, ...session };
    },
    async authenticate(sessionToken: string | undefined, allowPasswordChange = false) {
      const unauthorized = new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
      if (!sessionToken) throw unauthorized;

      const session = await sessions.find(sessionToken);
      if (!session) throw unauthorized;

      // Password resets and deactivation update the version in the same database write.
      const user = await repo.findActiveUser(session.userId, session.version);
      if (!user || (user.totpSecret && !session.totpVerified)) throw unauthorized;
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
      if (!user || (user.totpSecret && !session.totpVerified)) throw unauthorized;
      if (user.role !== 'ADMIN') throw new ApiError(403, 'FORBIDDEN', 'Admin access is required');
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
      const fresh = session.totpVerified ? await sessions.create(user.id, session.version + 1,true) : await sessions.create(user.id, session.version + 1);
      return { user: { id: user.id, email: user.email, role: user.role }, ...fresh };
    },
    async changeCustomerPassword(sessionToken: string | undefined, current: string, password: string, ip: string) {
      const unauthorized = new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
      if (!sessionToken) throw unauthorized;
      const session = await sessions.find(sessionToken);
      if (!session) throw unauthorized;
      const user = await repo.findActiveUser(session.userId, session.version);
      if (!user || (user.totpSecret && !session.totpVerified)) throw unauthorized;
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
    async cancelTotp(challengeToken:string){await totp.cancel(challengeToken);},
    async verifyTotp(challengeToken:string,code:string,ip:string){
      if(!await sessions.allowLogin('totp:'+ip,'totp:'+challengeToken))throw new ApiError(429,'RATE_LIMITED','Too many attempts');
      const account=await totp.verifyChallenge(challengeToken,code);
      const session=await sessions.create(account.id,account.version,true);
      return {user:{id:account.id,email:account.email,role:account.role},...session};
    },
    async configureTotp(token:string|undefined,operation:'status'|'begin'|'enable'|'disable',password:string,code:string,enrollment:string,ip:string){
      const session=token?await sessions.find(token):null;
      if(!token||!session)throw new ApiError(401,'UNAUTHENTICATED','A valid session is required');
      const account=await repo.findActiveUser(session.userId,session.version);
      if(!account||account.role!=='ADMIN'||account.mustChangePassword||(account.totpSecret&&!session.totpVerified))throw new ApiError(403,'FORBIDDEN','Admin access required');
      if(operation!=='status'&&!await sessions.allowLogin('totp-config:'+ip,'totp-config:'+account.email))throw new ApiError(429,'RATE_LIMITED','Too many attempts');
      return totp.configure(account.id,session.version,token,operation,password,code,enrollment);
    },
    async logout(sessionToken: string | undefined) {
      if (sessionToken) await sessions.revoke(sessionToken);
    },
    allowLogin: sessions.allowLogin,
  };
}
