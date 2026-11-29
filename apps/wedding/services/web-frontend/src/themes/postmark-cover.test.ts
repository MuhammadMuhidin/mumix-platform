import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('ships an independent HD Postmark cover and references it in Collections and DEMO', () => {
  const base = '../../public/storefront/';
  const cover = readFileSync(new URL(base + 'demo-id-2026-postmark-cover.png', import.meta.url));
  expect(cover.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(cover.readUInt32BE(16)).toBe(1024);
  expect(cover.readUInt32BE(20)).toBe(1536);
  expect(cover.length).toBeLessThan(5 * 1024 * 1024);
  const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
  for (const id of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
    expect(hash(cover)).not.toBe(hash(readFileSync(new URL(base + 'demo-id-2026-' + id + '-cover.webp', import.meta.url))));
  }
  const css = readFileSync(new URL('../app/storefront.css', import.meta.url), 'utf8');
  expect(css).toContain("url('/storefront/demo-id-2026-postmark-cover.png')");
  const migration = readFileSync(new URL('../../../invitation-service/prisma/migrations/20261125020000_postmark_demo_cover/migration.sql', import.meta.url), 'utf8');
  expect(migration).toContain('/storefront/demo-id-2026-postmark-cover.png?v=1');
  expect(migration).toContain("WHERE \"themeId\" = 'postmark'");
});
