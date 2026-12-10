import { z } from 'zod';
import { ApiError } from '@/shared/http';

const sessionSchema = z.strictObject({
  id: z.uuid(),
  email: z.email({ pattern: z.regexes.html5Email }),
  role: z.enum(['ADMIN', 'CUSTOMER']),
});

const customerSchema = z.strictObject({
  id: z.uuid(),
  email: z.email({ pattern: z.regexes.html5Email }),
  role: z.literal('CUSTOMER'),
  deletedAt: z.iso.datetime().nullable(),
  version: z.int().min(1),
});

export function createAuthClient(baseUrl: string) {
  async function read<T>(
    path: string,
    authorization: string,
    requestId: string,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const unavailable = new ApiError(503, 'AUTH_UNAVAILABLE', 'Account service is unavailable');
    const response = await fetch(new URL(path, baseUrl), {
      headers: { authorization, 'x-request-id': requestId },
      signal: AbortSignal.timeout(1500),
      redirect: 'error',
    }).catch(() => { throw unavailable; });

    if (response.status === 401) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'A valid session is required');
    }
    if (response.status === 403) {
      throw new ApiError(403, 'FORBIDDEN', 'Access is forbidden');
    }
    if (!response.ok) throw unavailable;

    const payload: unknown = await response.json().catch(() => { throw unavailable; });
    const parsed = z.strictObject({ success: z.literal(true), data: schema }).safeParse(payload);
    if (!parsed.success) throw unavailable;
    return parsed.data.data;
  }

  return {
    authenticate: (authorization: string, requestId: string) =>
      read('/auth/session', authorization, requestId, sessionSchema),
    listCustomers: (authorization: string, requestId: string) =>
      read('/users', authorization, requestId, z.array(customerSchema)),
  };
}
