'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { BackendError, call, readResponse, upstream } from '@/lib/backend';
import { formVersion, id } from '@/lib/contracts';
import { formError, type FormState } from '@/lib/forms';
import { musicTrack } from '@/lib/music';
import { requireSession } from '@/lib/session';

const metadata = z.strictObject({
  title: z.string().trim().min(1).max(120),
  license: z.string().trim().min(1).max(500),
});

export async function uploadTrack(uploadId: string, _state: FormState, form: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const file = form.get('file');
  const input = metadata.safeParse({ title: form.get('title'), license: form.get('license') });
  if (!id.safeParse(uploadId).success || !input.success) return { error: 'Isi judul dan sumber atau izin penggunaan lagu.' };
  if (!(file instanceof File) || !file.size || file.size > 5 * 1024 * 1024) {
    return { error: 'Pilih MP3 berukuran maksimal 5 MiB.' };
  }
  try {
    const options = {
      ...session, method: 'PUT' as const, timeout: 95_000,
      binary: file,
      headers: {
        'x-music-title': encodeURIComponent(input.data.title),
        'x-music-license': encodeURIComponent(input.data.license),
      },
    };
    const response = await upstream('invitation', `/admin/music/${uploadId}`, options);
    await readResponse('invitation', response, musicTrack, options);
    revalidatePath('/admin');
    return { success: 'Trek diunggah. Dengarkan pratinjau sebelum mengaktifkannya.' };
  } catch (error) {
    // Refresh after both rejected and interrupted uploads so the list reflects the reservation.
    revalidatePath('/admin');
    if (error instanceof BackendError && error.code === 'MUSIC_UPLOAD_CONFLICT') {
      return { error: 'Unggahan ini sudah dipakai untuk berkas lain. Muat ulang halaman untuk unggahan baru.' };
    }
    return formError(error);
  }
}

export async function updateTrackStatus(trackId: string, status: 'ACTIVE' | 'ARCHIVED' | 'BLOCKED'): Promise<FormState> {
  const session = await requireSession('ADMIN');
  if (!id.safeParse(trackId).success) return { error: 'Trek tidak valid.' };
  try {
    await call('invitation', `/admin/music/${trackId}`, musicTrack, { ...session, method: 'PATCH', body: { status } });
    revalidatePath('/admin');
    return { success: 'Status trek disimpan.' };
  } catch (error) {
    return formError(error);
  }
}

export async function saveDemoMusic(themeId: string, _state: FormState, form: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const expectedVersion = formVersion.safeParse(form.get('expectedVersion'));
  const selection = form.get('musicId');
  const musicId = id.nullable().safeParse(selection === '' ? null : selection);
  if (!expectedVersion.success || !musicId.success) return { error: 'Pilih trek DEMO yang tersedia.' };
  try {
    await call('invitation', `/admin/themes/${encodeURIComponent(themeId)}/music`, z.strictObject({
      themeId: z.string(), demoMusicId: id.nullable(), version: z.int(),
    }), { ...session, method: 'PATCH', body: { expectedVersion: expectedVersion.data, musicId: musicId.data } });
    revalidatePath('/admin');
    revalidatePath(`/demo/${themeId}`);
    return { success: 'Musik DEMO disimpan.' };
  } catch (error) {
    return formError(error);
  }
}
