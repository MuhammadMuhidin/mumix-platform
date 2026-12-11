import { z } from 'zod';
import { BackendError, call, unavailable } from '@/lib/backend';
import { id } from '@/lib/contracts';
import { musicRoute } from '@/lib/music';
import { readSession } from '@/lib/session';

const track = z.strictObject({ id });
const delivery = z.strictObject({ url: z.url({ protocol: /^https?$/ }) });
const cacheHeaders = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

async function serve(request: Request, context: RouteContext<'/api/music/[...segments]'>) {
  const parsed = musicRoute.safeParse((await context.params).segments);
  if (!parsed.success) return new Response(null, { status: 404, headers: cacheHeaders });
  const range = request.method === 'GET' ? request.headers.get('range') : null;
  if (range && !/^bytes=(?:\d{1,15}-\d{0,15}|-\d{1,15})$/.test(range)) {
    return new Response(null, { status: 416, headers: cacheHeaders });
  }
  try {
    const [scope] = parsed.data;
    const privateScope = scope === 'catalog' || scope === 'admin-catalog' || scope === 'review';
    const session = privateScope ? await readSession(scope === 'admin-catalog' ? 'ADMIN' : 'CUSTOMER') : null;
    if (privateScope && (!session || session.user.mustChangePassword
      || (scope === 'review' && session.user.role !== 'CUSTOMER'))) {
      return new Response(null, { status: 404, headers: cacheHeaders });
    }
    const token = process.env.MEDIA_DELIVERY_TOKEN;
    if (!token) throw unavailable();
    const { id: trackId } = await call('invitation', `/music/${(scope === 'admin-catalog' ? ['catalog', ...parsed.data.slice(1)] : parsed.data).join('/')}`, track, session ?? undefined);
    const { url } = await call('media', `/internal/music/${trackId}`, delivery, { token, requestId: session?.requestId });
    // MinIO signatures are for GET. A HEAD request returns only the object's headers.
    const object = await fetch(url, {
      headers: range ? { range } : {}, redirect: 'error', cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
    }).catch(() => { throw unavailable(); });
    const headers = new Headers(cacheHeaders);
    for (const name of ['content-range', 'accept-ranges']) {
      const value = object.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (object.ok) {
      headers.set('content-type', 'audio/mpeg');
      const size = object.headers.get('content-length');
      if (size) headers.set('content-length', size);
      if (request.method !== 'HEAD') return new Response(object.body, { status: object.status, headers });
      await object.body?.cancel();
      return new Response(null, { status: object.status, headers });
    }
    await object.body?.cancel();
    return new Response(null, { status: object.status === 416 ? 416 : 503, headers });
  } catch (error) {
    const status = error instanceof BackendError && [404, 410].includes(error.status) ? error.status : 503;
    return new Response(null, { status, headers: cacheHeaders });
  }
}

export const GET = serve;
export const HEAD = serve;
