'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { call } from '@/lib/backend';
import { customerMutation, email, formVersion, id, invitation, order, password } from '@/lib/contracts';
import { formError, type FormState } from '@/lib/forms';
import { requireSession } from '@/lib/session';
import { getTheme } from '@/themes';

const credentials = z.strictObject({ email, password });
const accountVersion = z.strictObject({ id, expectedVersion: formVersion });
const reset = accountVersion.extend({ password });
const assignment = z.strictObject({ customerId: id, themeId: z.string().min(1).max(128) });
const accountStatus = z.enum(['activate', 'deactivate']);

export async function createCustomer(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const body = credentials.safeParse({ email: data.get('email'), password: data.get('password') });
  if (!body.success) return { error: 'Gunakan email yang valid dan kata sandi 12–128 karakter.' };
  try {
    await call('auth', '/users', customerMutation, { ...session, method: 'POST', body: body.data });
    revalidatePath('/admin');
    return { success: 'Pelanggan dibuat.' };
  } catch (error) {
    return formError(error);
  }
}

export async function changeAccount(operation: string, _state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const body = accountVersion.safeParse({ id: data.get('id'), expectedVersion: data.get('expectedVersion') });
  if (!body.success || !accountStatus.safeParse(operation).success) return { error: 'Data pelanggan tidak valid.' };
  try {
    await call('auth', `/users/${body.data.id}/${operation}`, customerMutation, {
      ...session, method: 'PATCH', body: { expectedVersion: body.data.expectedVersion },
    });
    revalidatePath('/admin');
    return { success: operation === 'activate' ? 'Pelanggan diaktifkan.' : 'Pelanggan dinonaktifkan.' };
  } catch (error) {
    return formError(error);
  }
}

export async function resetPassword(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const body = reset.safeParse({ id: data.get('id'), expectedVersion: data.get('expectedVersion'), password: data.get('password') });
  if (!body.success) return { error: 'Gunakan kata sandi 12–128 karakter.' };
  try {
    const { id, ...change } = body.data;
    await call('auth', `/users/${id}/reset-password`, customerMutation, { ...session, method: 'POST', body: change });
    revalidatePath('/admin');
    return { success: 'Kata sandi diganti.' };
  } catch (error) {
    return formError(error);
  }
}

export async function assignTheme(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const body = assignment.safeParse({ customerId: data.get('customerId'), themeId: data.get('themeId') });
  if (!body.success || !getTheme(body.data.themeId)) return { error: 'Pilih pelanggan aktif dan tema yang tersedia.' };
  try {
    await call('order', '/admin/orders', order, { ...session, method: 'POST', body: body.data });
    revalidatePath('/admin');
    return { success: 'Tema ditetapkan.' };
  } catch (error) {
    return formError(error);
  }
}

export async function expireInvitation(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const input = accountVersion.safeParse({ id: data.get('id'), expectedVersion: data.get('expectedVersion') });
  if (!input.success) return { error: 'Data undangan tidak valid.' };
  try {
    const expired = await call('invitation', `/admin/invitations/${input.data.id}/expire`, invitation, {
      ...session, method: 'POST', body: { expectedVersion: input.data.expectedVersion },
    });
    revalidatePath('/admin');
    revalidatePath('/dashboard');
    revalidatePath(`/${expired.slug}`);
    return { success: 'Undangan kedaluwarsa.' };
  } catch (error) {
    return formError(error);
  }
}
