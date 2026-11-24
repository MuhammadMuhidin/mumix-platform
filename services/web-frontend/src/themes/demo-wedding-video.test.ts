import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('ships the shared demo video as a local MP4 before deployment', () => {
  const file = readFileSync(new URL('../../public/storefront/demo-wedding.mp4', import.meta.url));
  expect(file.toString('ascii', 4, 8)).toBe('ftyp');
  expect(file.length).toBeGreaterThan(100_000);
  expect(file.length).toBeLessThanOrEqual(4 * 1024 * 1024);
});
