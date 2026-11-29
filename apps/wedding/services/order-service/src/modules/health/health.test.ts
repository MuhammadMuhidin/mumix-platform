import { describe, expect, it, vi } from 'vitest';
import { createApp } from '@/app';

function createHealthApp(checkReadiness: () => Promise<void>) {
  return createApp({
    checkReadiness,
    orders: {
      assign: vi.fn(), listThemes: vi.fn(), changeTheme: vi.fn(), pending: vi.fn(), list: vi.fn(),
      history: vi.fn(), monitoring: vi.fn(), transition: vi.fn(), readInternal: vi.fn(),
    },
    auth: { authenticate: vi.fn() },
  }, false);
}

describe('GET /health', () => {
  it('reports readiness and echoes the request ID', async () => {
    const app = createHealthApp(async () => {});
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
    const app = createHealthApp(async () => { throw new Error('database offline'); });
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
    const app = createHealthApp(checkReadiness);
    try {
      const response = await app.inject('/health?unexpected=1');
      expect(response.statusCode).toBe(400);
      expect(checkReadiness).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });
});
