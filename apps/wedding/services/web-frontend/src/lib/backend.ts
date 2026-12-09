import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const service = {
  auth: () => process.env.AUTH_SERVICE_URL ?? 'http://wedding-core:4001',
  order: () => process.env.ORDER_SERVICE_URL ?? 'http://wedding-backend:4002',
  invitation: () => process.env.INVITATION_SERVICE_URL ?? 'http://wedding-backend:4003',
  media: () => process.env.MEDIA_SERVICE_URL ?? 'http://wedding-backend:4004',
};

const errorEnvelope = z.strictObject({
  success: z.literal(false),
  error: z.strictObject({ code: z.string(), message: z.string(), details: z.unknown().optional() }),
});

export class BackendError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

export function unavailable() {
  return new BackendError(503, 'SERVICE_UNAVAILABLE');
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD';
  body?: unknown;
  binary?: Blob;
  headers?: Record<string, string>;
  token?: string;
  requestId?: string;
  timeout?: number;
  clientIp?: string;
}

export async function upstream(target: keyof typeof service, path: string, options: Options = {}) {
  return fetch(new URL(path, service[target]()), {
    method: options.method ?? 'GET',
    headers: {
      ...options.headers,
      ...(options.binary ? { 'content-type': 'audio/mpeg' } : {}),
      'x-request-id': options.requestId ?? randomUUID(),
      ...(options.clientIp ? { 'x-forwarded-for': options.clientIp } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: options.binary ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(options.timeout ?? 5000),
  }).catch(() => { throw unavailable(); });
}

export async function call<T>(target: keyof typeof service, path: string, schema: z.ZodType<T>, options?: Options) {
  const response = await upstream(target, path, options);
  return readResponse(target, response, schema, options);
}

export async function readResponse<T>(target: keyof typeof service, response: Response, schema: z.ZodType<T>, options?: Options) {
  const payload: unknown = response.status === 204 ? { success: true } : await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorEnvelope.safeParse(payload);
    const code = parsed.success ? parsed.data.error.code : 'SERVICE_UNAVAILABLE';
    // No tokens, body, user data or URL parameters in diagnostic logs.
    if (response.status >= 500 || (response.status === 401 && options?.token)) {
      console.warn('Backend request rejected', { target, status: response.status, requestId: response.headers.get('x-request-id') });
    }
    throw new BackendError(response.status, code);
  }
  const parsed = z.strictObject({
    success: z.literal(true), data: schema, meta: z.record(z.string(), z.unknown()).optional(),
  }).safeParse(payload);
  if (!parsed.success) throw unavailable();
  return parsed.data.data;
}

export async function optional<T>(result: Promise<T>, code: string) {
  try {
    return await result;
  } catch (error) {
    if (error instanceof BackendError && error.status === 404 && error.code === code) return null;
    throw error;
  }
}
