import { z } from 'zod';
import { BackendError, call, unavailable } from '@/lib/backend';
import { id } from '@/lib/contracts';
import { listOrders, loadAssets } from '@/lib/customer';
import { readSession } from '@/lib/session';

const paramsSchema = z.strictObject({ orderId: id, assetId: id });
const delivery = z.strictObject({ url: z.url({ protocol: /^https?$/ }) });
const privateHeaders = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

export async function GET(request: Request, context: RouteContext<'/api/orders/[orderId]/media/preview/[assetId]'>) {
  try {
    const params = paramsSchema.safeParse(await context.params);
    if (!params.success) return new Response(null, { status: 404, headers: privateHeaders });
    const session = await readSession('CUSTOMER');
    if (!session || session.user.role !== 'CUSTOMER') return new Response(null, { status: 401, headers: privateHeaders });
    const { orderId, assetId } = params.data;
    const order = (await listOrders(session)).find(item => item.id === orderId);
    if (!order || order.status === 'EXPIRED') return new Response(null, { status: 404, headers: privateHeaders });
    const media = (await loadAssets(order, session)).find(item => item.id === assetId);
    if (!media?.variants) return new Response(null, { status: 404, headers: privateHeaders });
    const token = process.env.MEDIA_DELIVERY_TOKEN;
    if (!token) throw unavailable();
    const { url } = await call('media', `/internal/orders/${orderId}/media/${assetId}`, delivery, { token });
    const range = request.headers.get('range');
    if (range && !/^bytes=(?:\d{1,15}-\d{0,15}|-\d{1,15})$/.test(range)) return new Response(null, { status: 416, headers: privateHeaders });
    const object = await fetch(url, {
      headers: range ? { range } : {}, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30_000),
    });
    const headers = new Headers(privateHeaders);
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const value = object.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (object.ok) return new Response(object.body, { status: object.status, headers });
    await object.body?.cancel();
    return new Response(null, { status: object.status === 416 ? 416 : 503, headers: privateHeaders });
  } catch (error) {
    const status = error instanceof BackendError && [401, 403, 404, 410].includes(error.status) ? error.status : 503;
    return new Response(null, { status, headers: privateHeaders });
  }
}
