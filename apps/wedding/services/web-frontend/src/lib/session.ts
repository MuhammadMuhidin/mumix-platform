import { cache } from 'react';
import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { BackendError, call } from './backend';
import { sessionToken, user } from './contracts';

const cookieNames = {
  ADMIN: '__Host-wedding-admin-session',
  CUSTOMER: '__Host-wedding-customer-session',
} as const;
const cookieOptions = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;
export type Role = z.infer<typeof user>['role'];

export const readSession = cache(async (role: Role) => {
  const token = sessionToken.safeParse((await cookies()).get(cookieNames[role])?.value);
  if (!token.success) return null;
  const requestId = randomUUID();
  try {
    const account = await call('auth', '/auth/password-session', user.extend({mustChangePassword:z.boolean()}), { token: token.data, requestId });
    return account.role === role ? { user: account, token: token.data, requestId } : null;
  } catch (error) {
    if (error instanceof BackendError && error.status === 401) return null;
    throw error;
  }
});

export async function requireSession(role: Role, allowPasswordChange = false) {
  const session = await readSession(role);
  if (!session || session.user.role !== role) {
    redirect(role === 'ADMIN' ? '/admin/login' : '/dashboard/login');
  }
  if (session.user.mustChangePassword && !allowPasswordChange) redirect('/dashboard/change-password');
  return session;
}

// Recheck without React's request-local memoization when a downstream request
// rejected a previously validated session. Never treat service credential errors as logout.
export async function confirmSession(token: string, role: Role) {
  const account = await call('auth', '/auth/session', user, { token }).catch((error: unknown) => {
    if (error instanceof BackendError && error.status === 401) return null;
    throw error;
  });
  if (!account || account.role !== role) redirect(role === 'ADMIN' ? '/admin/login' : '/dashboard/login');
}

export async function setSession(role: Role, token: string, expiresIn: number) {
  (await cookies()).set(cookieNames[role], token, { ...cookieOptions, maxAge: expiresIn });
}

export async function clearSession(role: Role) {
  const session = await readSession(role);
  if (session) await call('auth', '/auth/logout', z.null(), { token: session.token, method: 'POST' });
  await expireSessionCookie(role);
}

export async function expireSessionCookie(role: Role) {
  (await cookies()).set(cookieNames[role], '', { ...cookieOptions, maxAge: 0 });
}
