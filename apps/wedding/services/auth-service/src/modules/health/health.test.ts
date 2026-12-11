import { describe, expect, it, vi } from 'vitest';
import { createApp } from '@/app';

function setup(checkReadiness: () => Promise<void>, trustProxy = false) {
  return createApp({
    checkReadiness,
    trustProxy,
    auth: { 
      login: vi.fn(), 
      authenticate: vi.fn(), 
      allowLogin: vi.fn(), 
      logout: vi.fn(),
      changeAdminPassword: vi.fn(),
      changeCustomerPassword: vi.fn(),
    },
    users: { create: vi.fn(), deactivate: vi.fn(), sendRecovery: vi.fn(), changeEmail: vi.fn(), list: vi.fn(), listRecovery: vi.fn(), activate: vi.fn() },
    recovery: { request: vi.fn(), consume: vi.fn(), confirmEmailChange: vi.fn() },
  }, false);
}

describe('GET /health', () => {
  it('reports readiness and echoes the request ID', async () => {
    const app = setup(async () => {});
    try {
      const response = await app.inject({ url: '/health', headers: { 'x-request-id': 'health-test' } });
      expect(response.statusCode).toBe(200);
      expect(response.headers['x-request-id']).toBe('health-test');
      expect(response.json()).toEqual({ success: true, data: { status: 'ok' } });
    } finally {
      await app.close();
    }
  });

  it('reports unavailable dependencies without exposing the underlying error', async () => {
    const app = setup(async () => { throw new Error('database offline'); });
    try {
      const response = await app.inject('/health');
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({
        success: false,
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Service dependencies are unavailable' },
      });
    } finally {
      await app.close();
    }
  });

  it('rejects unexpected query parameters before checking dependencies', async () => {
    const checkReadiness = vi.fn(async () => {});
    const app = setup(checkReadiness);
    try {
      const response = await app.inject('/health?unexpected=1');
      expect(response.statusCode).toBe(400);
      expect(checkReadiness).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });
});

describe('trusted proxy boundary', () => {
  it.each([
    { trustProxy: false, expected: '192.0.2.10' },
    { trustProxy: true, expected: '198.51.100.20' },
  ])('resolves the client IP with trustProxy=$trustProxy', async ({ trustProxy, expected }) => {
    const app = setup(async () => {}, trustProxy);
    app.get('/test-client-ip', async (request) => ({ ip: request.ip }));
    try {
      const response = await app.inject({
        url: '/test-client-ip',
        remoteAddress: '192.0.2.10',
        headers: { 'x-forwarded-for': '203.0.113.30, 198.51.100.20' },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ ip: expected });
    } finally {
      await app.close();
    }
  });
});
