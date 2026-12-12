import { z } from 'zod';
import { ApiError } from '@/shared/http';
import { createApp } from '@/app';
import { createMediaUseCases, registerMediaRoutes } from '@/modules/media';
import { createMusicStorage, registerMusicRoutes } from '@/modules/music';
import { validateUpload } from '@/shared/codecs';
import { scanUpload, ScannerError } from '@/shared/scanner';
import { createOrderGuard } from '@/shared/order-client';
import { createRuntime } from '@/shared/runtime';

// Domain runtime; do not bind a listener or register process signals at import time.
export function createMediaApiRuntime(env: NodeJS.ProcessEnv = process.env) {
  const orderUrl = z.url({ protocol: /^https?$/ }).default('http://127.0.0.1:4002').parse(env.ORDER_SERVICE_URL);
  const { config, prisma, storage, repo, jobs: createJobs, check } = createRuntime(4004, env);
  const app = createApp(async () => {
    await Promise.all([check(), jobs.check()]);
  });
  const jobs = createJobs(app);

  const deliveryToken = z.string().min(32).max(128).regex(/^[A-Za-z0-9_-]+$/).optional()
    .parse(env.MEDIA_DELIVERY_TOKEN || undefined);
  const invitationUrl = z.url({ protocol: /^https?$/ }).default('http://127.0.0.1:4003').parse(env.INVITATION_SERVICE_URL);
  async function requireClean(bytes: Buffer) {
    try { await scanUpload(bytes, env.CLAMAV_HOST, Number(env.CLAMAV_PORT ?? 3310)); }
    catch (error) {
      if (error instanceof ScannerError) throw new ApiError(error.status,
        error.status === 422 ? 'INVALID_MEDIA' : 'SERVICE_UNAVAILABLE', error.message);
      throw error;
    }
  }

  registerMediaRoutes(app, createMediaUseCases(repo, storage, createOrderGuard(orderUrl, invitationUrl), async (bytes, type) => {
    await requireClean(bytes);
    await validateUpload(bytes, type);
  },
    async (access, invitationVersion) => {
      if (!deliveryToken) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Publication credential is unavailable');
      const response = await fetch(new URL(`/orders/${access.orderId}/invitation/publish`, invitationUrl), {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
        headers: { authorization: access.authorization, 'x-request-id': access.requestId,
          'x-media-publication-token': deliveryToken, 'content-type': 'application/json' },
        body: JSON.stringify({ expectedVersion: invitationVersion }),
      }).catch(() => { throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Publication outcome unavailable'); });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const error = z.object({ error: z.object({ code: z.string(), message: z.string() }) }).safeParse(payload);
        if (error.success && response.status >= 400 && response.status < 500) {
          throw new ApiError(response.status, error.data.error.code, error.data.error.message);
        }
        throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Publication failed');
      }
      const result = z.object({ success: z.literal(true), data: z.object({ status: z.literal('LIVE') }).passthrough() }).safeParse(payload);
      if (!result.success) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Publication result unavailable');
      return result.data.data;
    }), jobs.enqueue, deliveryToken);

  registerMusicRoutes(app, createMusicStorage(storage, requireClean), deliveryToken);

  app.addHook('onClose', async () => {
    storage.close();
    await Promise.all([jobs.close(), prisma.$disconnect()]);
  });
  return { app, port: config.PORT, prepare: async () => { await storage.checkBucket(); } };
}
