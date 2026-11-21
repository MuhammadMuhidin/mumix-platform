import { describe, expect, it, vi } from 'vitest';
import { createApp } from '@/app';

describe('GET /health', () => {
  it('reports readiness and echoes the request ID', async () => {
    const app = createApp(async () => {}, false);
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
    const app = createApp(async () => { throw new Error('database offline'); }, false);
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
    const app = createApp(checkReadiness, false);
    try {
      const response = await app.inject('/health?unexpected=1');
      expect(response.statusCode).toBe(400);
      expect(checkReadiness).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });
});
