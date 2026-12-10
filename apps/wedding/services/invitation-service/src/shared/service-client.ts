import { z } from 'zod';
import { ApiError } from '@/shared/http';

const session = z.strictObject({
  id: z.uuid(),
  email: z.email({ pattern: z.regexes.html5Email }),
  role: z.enum(['ADMIN', 'CUSTOMER']),
});

const order = z.strictObject({
  id: z.uuid(),
  customerId: z.uuid(),
  themeId: z.string().min(1).max(128),
  status: z.enum(['ASSIGNED', 'LIVE', 'EXPIRED']),
  version: z.int().min(1).max(2_147_483_647),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

async function call<T>(
  url: URL,
  authorization: string,
  requestId: string,
  schema: z.ZodType<T>,
  unavailable: ApiError,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: { ...options?.headers, authorization, 'x-request-id': requestId },
    redirect: 'error',
    signal: AbortSignal.timeout(1500),
  }).catch(() => { throw unavailable; });
  if (response.status === 401 || response.status === 403) {
    const code = response.status === 401 ? 'UNAUTHENTICATED' : 'FORBIDDEN';
    throw new ApiError(response.status, code, 'Access is forbidden');
  }
  if (response.status === 409) throw new ApiError(409, 'ORDER_CONFLICT', 'Order state or version has changed');
  if (!response.ok) throw unavailable;

  const parsed = z.strictObject({ success: z.literal(true), data: schema })
    .safeParse(await response.json().catch(() => { throw unavailable; }));
  if (!parsed.success) throw unavailable;
  return parsed.data.data;
}

export function createAuthClient(baseUrl: string) {
  return {
    authenticate(authorization: string, requestId: string) {
      return call(new URL('/auth/session', baseUrl), authorization, requestId, session,
        new ApiError(503, 'AUTH_UNAVAILABLE', 'Account service is unavailable'));
    },
  };
}

export function createOrderClient(baseUrl: string, token: string) {
  return {
    async listThemeAvailability(requestId: string) {
      const response = await call(new URL('/internal/themes/availability', baseUrl), `Bearer ${token}`,
        requestId, z.array(z.strictObject({
          themeId: z.string(), active: z.boolean(), version: z.int(),
          draftCount: z.int(), liveCount: z.int(),
        })), new ApiError(503, 'ORDER_UNAVAILABLE', 'Order service is unavailable')).catch((error: unknown) => {
          // This route uses a service credential, not the browser session.
          if (error instanceof ApiError && (error.statusCode === 401 || error.statusCode === 403)) {
            throw new ApiError(503, 'ORDER_SERVICE_AUTH_FAILED', 'Order service authentication failed');
          }
          throw error;
        });
      return response;
    },
    async findOwned(id: string, authorization: string, requestId: string) {
      const orders = await call(new URL('/orders', baseUrl), authorization, requestId, z.array(order),
        new ApiError(503, 'ORDER_UNAVAILABLE', 'Order service is unavailable'));
      const owned = orders.find((item) => item.id === id);
      if (!owned) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order was not found');
      return owned;
    },
    async transition(id: string, status: 'LIVE' | 'EXPIRED', expectedVersion: number, requestId: string) {
      const url = new URL(`/internal/orders/${id}/status`, baseUrl);
      const authorization = `Bearer ${token}`;
      const unavailable = new ApiError(503, 'ORDER_UNAVAILABLE', 'Order service is unavailable');
      let updated: z.infer<typeof order>;
      try {
        updated = await call(url, authorization, requestId, order, unavailable, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ status, expectedVersion }),
        });
      } catch (error) {
        if (!(error instanceof ApiError) || error.statusCode !== 409) throw error;
        // The update may have committed before its response was lost.
        updated = await call(url, authorization, requestId, order, unavailable);
      }
      if (updated.id !== id || updated.status !== status || updated.version !== expectedVersion + 1) {
        throw new ApiError(409, 'ORDER_CONFLICT', 'Order state or version has changed');
      }
    },
  };
}
