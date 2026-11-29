import { z } from 'zod';
import { BackendError, call, unavailable } from '@/lib/backend';
import { id, slugSyntax } from '@/lib/contracts';
import { readPublicInvitation } from '@/lib/public-invitation';
import { draftContent } from '@/themes/contract';

const paramsSchema = z.strictObject({ slug: slugSyntax, assetId: id });
const delivery = z.strictObject({ url: z.url({ protocol: /^https?$/ }) });

export async function GET(request: Request, context: RouteContext<'/api/media/[slug]/[assetId]'>) {
  const params = paramsSchema.safeParse(await context.params);
  if (!params.success) return new Response(null, { status: 404 });
  try {
    const { slug, assetId } = params.data;
    const invitation = await readPublicInvitation(slug);
    const parsed = draftContent.safeParse(invitation.content);
    if (!parsed.success || !parsed.data.media.some(({ id }) => id === assetId)) return new Response(null, { status: 404 });

    const token = process.env.MEDIA_DELIVERY_TOKEN;
    if (!token) throw unavailable();
    const { orderId } = await call('invitation', `/internal/public-invitations/${slug}`, z.strictObject({ orderId: id }), { token });
    const { url } = await call('media', `/internal/orders/${orderId}/media/${assetId}`, delivery, { token });
    const range = request.headers.get('range');
    if (range && !/^bytes=(?:\d{1,15}-\d{0,15}|-\d{1,15})$/.test(range)) return new Response(null, { status: 416 });
    const object = await fetch(url, {
      headers: range ? { range } : {}, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30_000),
    }).catch(() => { throw unavailable(); });

    const headers = new Headers({ 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const value = object.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (object.ok) return new Response(object.body, { status: object.status, headers });
    await object.body?.cancel();
    return new Response(null, { status: object.status === 416 ? 416 : 503 });
  } catch (error) {
    const status = error instanceof BackendError && [404, 410].includes(error.status) ? error.status : 503;
    return new Response(null, { status });
  }
}
