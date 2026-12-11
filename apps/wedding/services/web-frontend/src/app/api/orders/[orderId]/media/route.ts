import { z } from 'zod';
import { BackendError, call, unavailable } from '@/lib/backend';
import { asset, formVersion, id, mediaType } from '@/lib/contracts';
import { formError } from '@/lib/forms';
import { readSession } from '@/lib/session';

const reservation = z.strictObject({
  asset,
  upload: z.strictObject({
    url: z.url({ protocol: /^https?$/ }),
    expiresInSeconds: z.int().positive(),
    headers: z.strictObject({ 'content-type': mediaType, 'content-length': z.string().regex(/^\d+$/) }),
  }),
});

const activeUploads = new Set<string>();
const maxConcurrentUploads = 4;

async function boundedBody(request: Request, size: number) {
  if (!request.body) throw new BackendError(422, 'UPLOAD_MISMATCH');
  const reader = request.body.getReader();
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]);
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) cancel();
  const bytes = new Uint8Array(size);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > size) throw new BackendError(422, 'UPLOAD_MISMATCH');
      bytes.set(value, offset);
      offset += value.byteLength;
    }
    if (signal.aborted || offset !== size) throw new BackendError(422, 'UPLOAD_MISMATCH');
    return new Blob([bytes]);
  } finally {
    signal.removeEventListener('abort', cancel);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function uploadError(status: number, code: string, message: string) {
  return Response.json({ success: false, error: { code, message } }, { status });
}

export async function POST(request: Request, context: RouteContext<'/api/orders/[orderId]/media'>) {
  // Upload requests come from the same browser origin and require a customer session.
  if (request.headers.get('sec-fetch-site') !== 'same-origin') {
    return uploadError(403, 'FORBIDDEN', 'Unggahan harus berasal dari halaman editor.');
  }
  let release: (() => void) | undefined;
  try {
    const session = await readSession('CUSTOMER');
    if (!session || session.user.role !== 'CUSTOMER') {
      return uploadError(401, 'UNAUTHENTICATED', 'Masuk kembali untuk mengunggah media.');
    }
    const orderId = id.parse((await context.params).orderId);
    const version = formVersion.parse(request.headers.get('x-order-version'));
    const contentType = mediaType.parse(request.headers.get('content-type'));
    const lengthHeader = request.headers.get('content-length');
    const sizeBytes = z.string().regex(/^\d{1,8}$/).transform(Number).pipe(z.int().positive()).parse(lengthHeader);
    const previous = request.headers.get('x-replaces-id');
    const replacesId = previous ? id.parse(previous) : undefined;
    const limit = (contentType === 'video/mp4' ? 50 : 5) * 1024 * 1024;
    if (sizeBytes > limit) throw new BackendError(413, 'MEDIA_TOO_LARGE');

    const userId = session.user.id;
    if (activeUploads.has(userId) || activeUploads.size >= maxConcurrentUploads) throw new BackendError(429, 'RATE_LIMITED');
    activeUploads.add(userId);
    release = () => { activeUploads.delete(userId); };
    const base = `/orders/${orderId}/media`;
    const reserved = await call('media', `${base}/uploads`, reservation, {
      ...session, method: 'POST', body: { expectedVersion: version, contentType, sizeBytes, replacesId },
    });
    const assetPath = `${base}/${reserved.asset.id}`;
    try {
      // Authorize and reserve quota before reading the request body.
      const file = await boundedBody(request, sizeBytes);
      const response = await fetch(reserved.upload.url, {
        method: 'PUT', body: file, headers: reserved.upload.headers,
        redirect: 'error', signal: AbortSignal.timeout(30_000),
      });
      await response.body?.cancel();
      if (!response.ok) throw unavailable();
      await call('media', `${assetPath}/confirm`, asset, {
        ...session, method: 'POST', body: { expectedVersion: version }, timeout: 65_000,
      });
    } catch (error) {
      await call('media', assetPath, z.undefined(), {
        ...session, method: 'DELETE', body: { expectedVersion: version },
      }).catch(() => undefined);
      throw error;
    }
    return Response.json({ success: true, data: { id: replacesId ?? reserved.asset.id, status: 'ATTACHED' } }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return uploadError(400, 'INVALID_INPUT', 'Pilih berkas JPG, PNG, WebP, atau MP4 yang valid.');
    }
    const message = formError(error).error ?? 'Unggahan gagal.';
    return error instanceof BackendError
      ? uploadError(error.status, error.code, message)
      : uploadError(503, 'SERVICE_UNAVAILABLE', message);
  } finally {
    release?.();
  }
}
