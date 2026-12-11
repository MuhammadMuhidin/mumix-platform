'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { call } from '@/lib/backend';
import { customerMutation, email, formVersion, id, invitation, order } from '@/lib/contracts';
import { formError, type FormState } from '@/lib/forms';
import { requireSession } from '@/lib/session';
import { getTheme } from '@/themes';

const credentials = z.strictObject({ email });
const accountVersion = z.strictObject({ id, expectedVersion: formVersion });
const recoveryAction = z.enum(['reset', 'resend-setup', 'resend-reset']);
const assignment = z.strictObject({ customerId: id, themeId: z.string().min(1).max(128) });
const accountStatus = z.enum(['activate', 'deactivate']);

const themePricing = z.strictObject({
  themeId: z.string().min(1).max(128),
  expectedVersion: formVersion,
  price: z.coerce.number().int().min(0).max(2_000_000_000),
  originalPrice: z.coerce.number().int().min(1).max(2_000_000_000),
}).refine((value) => value.originalPrice > value.price);
const themeToggle = z.strictObject({
  themeId: z.string().min(1).max(128),
  expectedVersion: formVersion,
  active: z.enum(['true', 'false']).transform((value) => value === 'true'),
});

export async function saveThemePrice(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const input = themePricing.safeParse({
    themeId: data.get('themeId'), expectedVersion: data.get('expectedVersion'),
    price: data.get('price'), originalPrice: data.get('originalPrice'),
  });
  if (!input.success) return { error: 'Harga coret harus lebih besar daripada harga tampil. Gunakan angka rupiah bulat.' };
  try {
    const { themeId, ...body } = input.data;
    await call('invitation', `/admin/themes/${encodeURIComponent(themeId)}/pricing`,
      z.strictObject({ themeId: z.string(), price: z.int(), originalPrice: z.int(), version: z.int() }),
      { ...session, method: 'PATCH', body });
    revalidatePath('/admin');
    revalidatePath('/collections');
    revalidatePath('/cart');
    return { success: 'Harga tema diperbarui.' };
  } catch (error) {
    return formError(error);
  }
}

export async function setThemeAvailability(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const input = themeToggle.safeParse({
    themeId: data.get('themeId'), expectedVersion: data.get('expectedVersion'), active: data.get('active'),
  });
  if (!input.success) return { error: 'Status tema tidak valid.' };
  try {
    const { themeId, ...body } = input.data;
    await call('order', `/admin/themes/${encodeURIComponent(themeId)}/availability`,
      z.strictObject({ themeId: z.string(), active: z.boolean(), version: z.int() }),
      { ...session, method: 'PATCH', body });
    revalidatePath('/admin');
    revalidatePath('/collections');
    revalidatePath('/cart');
    revalidatePath('/');
    revalidatePath(`/demo/${themeId}`);
    return { success: body.active ? 'Tema diaktifkan.' : 'Tema dinonaktifkan.' };
  } catch (error) {
    return formError(error);
  }
}

export async function createCustomer(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const body = credentials.safeParse({ email: data.get('email') });
  if (!body.success) return { error: 'Gunakan email yang valid.' };
  try {
    await call('auth', '/users', customerMutation, { ...session, method: 'POST', body: body.data });
    revalidatePath('/admin');
    return { success: 'Pelanggan dibuat. Email pengaturan kata sandi masuk antrean.' };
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

export async function changeCustomerEmail(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const action = data.get('operation') ?? 'request';
  const schema = z.discriminatedUnion('action', [
    accountVersion.extend({ action: z.literal('request'), email }),
    accountVersion.extend({ action: z.enum(['resend', 'cancel']) }),
  ]);
  const input = schema.safeParse({
    id: data.get('id'), expectedVersion: data.get('expectedVersion'), action,
    ...(action === 'request' ? { email: data.get('email') } : {}),
  });
  if (!input.success) return { error: 'Gunakan email yang valid.' };
  try {
    const { id, ...body } = input.data;
    await call('auth', `/users/${id}/email`, z.strictObject({ id: z.uuid(), email }), {
      ...session, method: 'PATCH', body,
    });
    revalidatePath('/admin');
    return { success: action === 'cancel' ? 'Perubahan email dibatalkan.' : 'Konfirmasi perubahan email masuk antrean.' };
  } catch (error) {
    return formError(error);
  }
}

export async function sendPasswordEmail(action: z.infer<typeof recoveryAction>, _state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const body = accountVersion.safeParse({ id: data.get('id'), expectedVersion: data.get('expectedVersion') });
  if (!body.success || !recoveryAction.safeParse(action).success) return { error: 'Data pelanggan tidak valid.' };
  try {
    const { id, ...change } = body.data;
    const queued = await call('auth', `/users/${id}/reset-password`, z.strictObject({ id: z.uuid(), email }), {
      ...session, method: 'POST', body: { ...change, action },
    });
    revalidatePath('/admin');
    return { success: `Email ke ${queued.email} masuk antrean.` };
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
