import { expect, it } from 'vitest';
import { GET } from './route';

it('returns a non-cacheable successful health response', async () => {
  const response = GET();
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  await expect(response.json()).resolves.toEqual({ success: true, data: { status: 'ok' } });
});
