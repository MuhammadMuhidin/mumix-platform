import { z } from 'zod';

const uploadError = z.object({ error: z.object({ message: z.string() }) });
const uploadResult = z.object({ data: z.object({ id: z.uuid() }) });

export async function uploadMedia(orderId: string, orderVersion: number, file: File, replaces?: string) {
  const response = await fetch(`/api/orders/${orderId}/media`, {
    method: 'POST', body: file,
    headers: {
      'content-type': file.type || 'application/octet-stream',
      'x-order-version': String(orderVersion),
      ...(replaces ? { 'x-replaces-id': replaces } : {}),
    },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = uploadError.safeParse(body);
    throw new Error(parsed.success ? parsed.data.error.message : 'Unggahan gagal. Coba lagi.');
  }
  const result = uploadResult.safeParse(body);
  if (!result.success) throw new Error('Respons unggahan tidak valid.');
  return result.data.data.id;
}
