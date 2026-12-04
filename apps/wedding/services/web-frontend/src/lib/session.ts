import { cache } from 'react';
import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { BackendError, call } from './backend';
import { sessionToken, user } from './contracts';

const cookieName = 'wedding_session';
const challengeCookie='wedding_totp_challenge';
export async function readTotpChallenge(){return sessionToken.safeParse((await cookies()).get(challengeCookie)?.value).data??null;}
export async function setTotpChallenge(token:string){const jar=await cookies();const existing=sessionToken.safeParse(jar.get(cookieName)?.value);if(existing.success)await call('auth','/auth/logout',z.null(),{token:existing.data,method:'POST'});jar.delete(cookieName);jar.set(challengeCookie,token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/',maxAge:300});}
export async function clearTotpChallenge(){(await cookies()).delete(challengeCookie);}
export type Role = z.infer<typeof user>['role'];

export function resolveDestination(account: { role: Role; mustChangePassword: boolean }) {
  if (account.mustChangePassword && account.role === 'CUSTOMER') return '/dashboard/change-password';
  return account.role === 'ADMIN' ? '/admin' : '/dashboard';
}

export const readSession = cache(async () => {
  const token = sessionToken.safeParse((await cookies()).get(cookieName)?.value);
  if (!token.success) return null;
  const requestId = randomUUID();
  try {
    const account = await call('auth', '/auth/password-session', user.extend({mustChangePassword:z.boolean()}), { token: token.data, requestId });
    // Existing admin provisioning never issues temporary passwords. Reject an unsupported state rather than looping between role-specific routes.
    if (account.role === 'ADMIN' && account.mustChangePassword) return null;
    return { user: account, token: token.data, requestId };
  } catch (error) {
    if (error instanceof BackendError && error.status === 401) return null;
    throw error;
  }
});

export async function requireSession(role: Role, allowPasswordChange = false) {
  const session = await readSession();
  if (!session) redirect('/login');
  if (session.user.role !== role || (session.user.mustChangePassword && !allowPasswordChange)) redirect(resolveDestination(session.user));
  return session;
}

// Recheck without React's request-local memoization when a downstream request
// rejected a previously validated session. Never treat service credential errors as logout.
export async function confirmSession(token: string, role: Role) {
  const account = await call('auth', '/auth/session', user, { token }).catch((error: unknown) => {
    if (error instanceof BackendError && error.status === 401) return null;
    throw error;
  });
  if (!account || account.role !== role) redirect('/login');
}

export async function setSession(token: string, expiresIn: number) {
  await clearTotpChallenge();
  (await cookies()).set(cookieName, token, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: expiresIn,
  });
}

export async function clearSession() {
  const jar = await cookies();
  const token = sessionToken.safeParse(jar.get(cookieName)?.value);
  // Do not report a successful logout until the backend has revoked the token.
  if (token.success) await call('auth', '/auth/logout', z.null(), { token: token.data, method: 'POST' });
  jar.delete(cookieName);
  jar.delete(challengeCookie);
}
