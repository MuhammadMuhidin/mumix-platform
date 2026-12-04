'use server';

import { redirect } from 'next/navigation';
import { trustedClientIp } from './trusted-client-ip';
import { z } from 'zod';
import { call } from './backend';
import { email, role, sessionToken, user } from './contracts';
import { formError, type FormState } from './forms';
import { clearSession, setSession, requireSession, type Role } from './session';

const loginFields = z.strictObject({
  email, password: z.string().min(1).max(128), website: z.string().max(255),
});
const loginResult = z.strictObject({ user, sessionToken, expiresIn: z.int().positive().max(604800) });

export async function login(expectedRole: Role, _state: FormState, data: FormData): Promise<FormState> {
  const parsed = loginFields.safeParse({
    email: data.get('email'), password: data.get('password'), website: data.get('website') ?? '',
  });
  if (!parsed.success || !role.safeParse(expectedRole).success) return { error: 'Masukkan email dan kata sandi yang valid.' };

  try {
    const session = await call('auth', '/auth/login', loginResult, { method: 'POST', body: parsed.data, clientIp: await trustedClientIp() });
    if (session.user.role !== expectedRole) {
      await call('auth', '/auth/logout', z.null(), { token: session.sessionToken, method: 'POST' });
      return { error: 'Email atau kata sandi salah.' };
    }
    await setSession(session.sessionToken, session.expiresIn);
  } catch (error) {
    return formError(error);
  }
  redirect(expectedRole === 'ADMIN' ? '/admin' : '/dashboard');
}

export async function logout(expectedRole: Role) {
  const selectedRole = role.parse(expectedRole);
  await clearSession(selectedRole);
  if (selectedRole === 'ADMIN' && process.env.ADMIN_SSO_ENABLED === '1') redirect('https://auth.mumix.biz.id/realms/mumix-admin/protocol/openid-connect/logout?client_id=mumix-wedding&post_logout_redirect_uri=https%3A%2F%2Fwedding.mumix.biz.id%2Fadmin%2Flogin');
  redirect('/');
}

export async function changeAdminPassword(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const parsed = z.strictObject({ current: z.string().min(1).max(128), password: z.string().min(15).max(128), confirmation: z.string().min(15).max(128) }).safeParse({
    current: data.get('current'), password: data.get('password'), confirmation: data.get('confirmation'),
  });
  if (!parsed.success || parsed.data.password !== parsed.data.confirmation || parsed.data.password === parsed.data.current)
    return { error: 'Kata sandi baru harus berbeda, minimal 15 karakter, dan konfirmasi harus cocok.' };
  try {
    const fresh = await call('auth', '/auth/change-password', loginResult, { method: 'POST', body: parsed.data, token: session.token, clientIp: await trustedClientIp() });
    await setSession(fresh.sessionToken, fresh.expiresIn);
  } catch (error) {
    return formError(error);
  }
  redirect('/admin');
}

export async function changeCustomerPassword(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('CUSTOMER', true);
  const parsed = z.strictObject({ current: z.string().max(128), password: z.string().min(15).max(128), confirmation: z.string().min(15).max(128) }).safeParse({
    current: data.get('current') ?? '', password: data.get('password'), confirmation: data.get('confirmation'),
  });
  if (!parsed.success || parsed.data.password !== parsed.data.confirmation || (!session.user.mustChangePassword && !parsed.data.current))
    return { error: 'Kata sandi baru minimal 15 karakter dan konfirmasi harus cocok.' };
  try {
    const fresh = await call('auth', '/auth/customer-password', loginResult, { method: 'POST', body: parsed.data, token: session.token, clientIp: await trustedClientIp() });
    await setSession(fresh.sessionToken, fresh.expiresIn);
  } catch (error) { return formError(error); }
  redirect('/dashboard');
}
