'use server';

import { isIP } from 'node:net';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { call } from '@/lib/backend';
import { guestName, rsvpResult, slugSyntax, wishResult } from '@/lib/contracts';
import { formError, type FormState } from '@/lib/forms';

const guest = z.strictObject({ name: guestName, website: z.string().max(256) });
const wish = guest.extend({ message: z.string().trim().min(1).max(500) });
const rsvp = guest.extend({
  attendance: z.enum(['HADIR', 'TIDAK_HADIR']),
  guestCount: z.string().regex(/^(?:[1-9]|10)$/).transform(Number),
});
async function clientIp() {
  // Enable only when the ingress proxy overwrites X-Real-IP for every request.
  if (process.env.TRUST_INGRESS_REAL_IP !== 'true') return undefined;
  const address = (await headers()).get('x-real-ip');
  return address && isIP(address) ? address : undefined;
}

const guestFields = (data: FormData) => ({ name: data.get('name'), website: data.get('website') ?? '' });

export async function sendWish(slug: string, _state: FormState, data: FormData): Promise<FormState> {
  const body = wish.safeParse({ ...guestFields(data), message: data.get('message') });
  if (!slugSyntax.safeParse(slug).success || !body.success) return { error: 'Isi nama dan ucapan yang valid.' };
  try {
    await call('invitation', `/${slug}/wishes`, wishResult, { method: 'POST', clientIp: await clientIp(), body: body.data });
    revalidatePath(`/${slug}`);
    return { success: 'Ucapan terkirim.' };
  } catch (error) {
    return formError(error);
  }
}

export async function sendRsvp(slug: string, _state: FormState, data: FormData): Promise<FormState> {
  const attendance = data.get('attendance');
  const body = rsvp.safeParse({
    ...guestFields(data), attendance, guestCount: attendance === 'TIDAK_HADIR' ? '1' : data.get('guestCount'),
  });
  if (!slugSyntax.safeParse(slug).success || !body.success) return { error: 'Periksa nama, kehadiran, dan jumlah tamu.' };
  try {
    await call('invitation', `/${slug}/rsvp`, rsvpResult, {
      method: 'POST', clientIp: await clientIp(), body: { ...body.data, guestCount: body.data.attendance === 'HADIR' ? body.data.guestCount : 0 },
    });
    revalidatePath(`/${slug}`);
    return { success: 'RSVP terkirim.' };
  } catch (error) {
    return formError(error);
  }
}
