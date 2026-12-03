'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { call } from '@/lib/backend';
import { id, invitation, slug, version } from '@/lib/contracts';
import { listOrders, loadAssets, loadInvitation } from '@/lib/customer';
import { formError, type FormState } from '@/lib/forms';
import { requireSession } from '@/lib/session';
import { getTheme } from '@/themes';
import { draftContent } from '@/themes/contract';

const draftVersion = z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.union([version, z.literal(0)]));

function event(data: FormData, prefix: string) {
  function read(suffix: string) {
    const value = data.get(`${prefix}${suffix}`);
    return typeof value === 'string' ? value.trim() : value ?? '';
  }
  return {
    title: read('Title'), date: read('Date'), time: read('Time'),
    venue: read('Venue'), address: read('Address'), mapsUrl: read('MapsUrl'),
  };
}

export async function saveInvitation(orderId: string, _state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('CUSTOMER');
  const expectedVersion = draftVersion.safeParse(data.get('expectedVersion'));
  const selected = data.get('musicId');
  const musicId = id.nullable().optional().safeParse(selected === '' ? null : selected ?? undefined);
  if (!musicId.success) return { error: 'Pilihan musik tidak valid.' };
  const review = data.get('intent') === 'review';
  if (!id.safeParse(orderId).success || !expectedVersion.success) return { error: 'Pesanan atau versi tidak valid.' };
  const path = `/orders/${orderId}/invitation`;
  const editor = `/dashboard/${orderId}`;

  try {
    const order = (await listOrders(session)).find(({ id }) => id === orderId);
    if (!order) return { error: 'Pesanan tidak ditemukan.' };
    const current = await loadInvitation(orderId, session);
    const status = current && current.status !== 'ASSIGNED' ? current.status : order.status;
    if (status === 'EXPIRED') return { error: 'Undangan sudah kedaluwarsa.' };
    if (status !== 'ASSIGNED') return { error: 'Undangan LIVE tidak dapat diubah.' };
    if ((current?.version ?? 0) !== expectedVersion.data) {
      return { error: 'Data telah berubah. Muat ulang halaman sebelum mencoba lagi.' };
    }

    const theme = getTheme(order.themeId);
    if (!theme) return { error: 'Tema pesanan tidak tersedia.' };
    const address = slug.safeParse(data.get('slug'));
    if (!address.success) return { error: 'Gunakan alamat unik berisi 3–60 huruf kecil, angka, atau tanda hubung.' };
    const second = event(data, 'second');
    const assets = await loadAssets(order, session);
    if (review && assets.some(item => item.replacing || !item.variants)) return { error: 'Tunggu sampai seluruh foto dan video selesai diproses.' };
    const media = assets.map(({ id, kind }) => ({ id, kind }));
    const photoRoles = ['coverPhoto', 'groomPhoto', 'bridePhoto'] as const;
    for (const field of photoRoles) {
      const selected = data.get(field);
      if (!selected) continue;
      const photo = assets.find(({ id, kind }) => kind === 'PHOTO' && id === selected);
      if (!photo) return { error: 'Foto yang dipilih belum tersedia. Muat ulang media, lalu simpan kembali.' };
      if (!photo.variants) return { error: 'Foto sampul atau mempelai masih diproses. Tunggu hingga pratinjau tampil, lalu simpan kembali.' };
    }
    const portrait = (field: string) => media.find(({ id, kind }) => kind === 'PHOTO' && id === data.get(field))?.id;
    const rawContent = {
      bride: data.get('bride'), groom: data.get('groom'), story: data.get('story'),
      welcome: data.get('welcome') ?? undefined, prayer: data.get('prayer') ?? undefined,
      verse: { text: data.get('verseText'), translation: data.get('verseTranslation'), source: data.get('verseSource') },
      groomPhoto: portrait('groomPhoto'), bridePhoto: portrait('bridePhoto'), coverPhoto: portrait('coverPhoto'),
      family: {
        brideFather: data.get('brideFather'), brideMother: data.get('brideMother'), brideChildOrder: data.get('brideChildOrder'),
        groomFather: data.get('groomFather'), groomMother: data.get('groomMother'), groomChildOrder: data.get('groomChildOrder'),
      },
      events: [event(data, 'first'), ...(Object.values(second).some(Boolean) ? [second] : [])],
      gift: { bank: data.get('bank'), account: data.get('account'), holder: data.get('holder') },
      media,
    };
    const content = (review ? theme.schema : draftContent).safeParse(rawContent);
    if (!content.success) {
      const issue = content.error.issues.find(({ code }) => code === 'custom');
      return { error: issue?.message ?? 'Periksa kembali detail undangan.' };
    }

    const saved = await call('invitation', path, invitation, {
      ...session, method: 'PUT', body: { expectedVersion: expectedVersion.data, slug: address.data, content: content.data, musicId: musicId.data },
    });
    revalidatePath(editor);
    revalidatePath(`${editor}/review`);
    // Saving stays on the current route; only review navigates away.
    if (!review) return { success: 'Undangan tersimpan.', savedVersion: saved.version, previousVersion: expectedVersion.data };
  } catch (error) {
    return formError(error);
  }
  redirect(`${editor}/review`);
}

export async function publishInvitation(orderId: string, reviewedVersion: number, reviewedMedia: string[]): Promise<FormState> {
  const session = await requireSession('CUSTOMER');
  if (!id.safeParse(orderId).success || !version.safeParse(reviewedVersion).success) return { error: 'Pesanan tidak valid.' };
  const editor = `/dashboard/${orderId}`;
  try {
    const order = (await listOrders(session)).find(item => item.id === orderId);
    const current = order && await loadInvitation(orderId, session);
    if (!order || !current || order.status !== 'ASSIGNED' || current.status !== 'ASSIGNED' || current.version !== reviewedVersion) {
      return { error: 'Data telah berubah. Kembali ke editor dan review ulang.' };
    }
    await call('media', `/orders/${orderId}/media/publish`, invitation, {
      ...session, method: 'POST', timeout: 45_000,
      body: { expectedVersion: order.version, invitationVersion: reviewedVersion, revisions: reviewedMedia },
    });
    revalidatePath('/admin');
    revalidatePath('/dashboard');
    revalidatePath(editor);
    revalidatePath(`${editor}/review`);
    revalidatePath(`/${current.slug}`);
  } catch (error) {
    return formError(error);
  }
  redirect(`${editor}?tersimpan=live`);
}
