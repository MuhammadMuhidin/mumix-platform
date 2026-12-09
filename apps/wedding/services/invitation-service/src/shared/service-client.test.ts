import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAuthClient, createOrderClient } from './service-client';

afterEach(() => vi.unstubAllGlobals());

describe('service authentication error classification', () => {
  it('treats internal catalog authorization rejection as a service outage', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
    await expect(createOrderClient('http://wedding-backend:4002', 'test-token')
      .listThemeAvailability('test-request')).rejects.toMatchObject({
      statusCode: 503, code: 'ORDER_SERVICE_AUTH_FAILED',
    });
  });

  it('preserves a genuine user session rejection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
    await expect(createAuthClient('http://wedding-core:4001').authenticate('Bearer test-token', 'test-request'))
      .rejects.toMatchObject({ statusCode: 401, code: 'UNAUTHENTICATED' });
  });
});
