import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const themes = ['minangkala', 'singgasana-minang'] as const;
const photos = themes.map(theme => `demo-id-2026-${theme}-cover.webp`);
const files = photos.map(photo => readFileSync(new URL(`../../public/storefront/${photo}`, import.meta.url)));

describe('Minangkabau DEMO covers', () => {
  it('ships two distinct WebP photographs', () => {
    for (const file of files) {
      expect(file.toString('ascii', 0, 4)).toBe('RIFF');
      expect(file.toString('ascii', 8, 12)).toBe('WEBP');
    }
    expect(new Set(files.map(file => createHash('sha256').update(file).digest('hex'))).size).toBe(themes.length);
  });

  it.each(photos)('uses %s in Collections and the demo migration', photo => {
    const css = readFileSync(new URL('../app/storefront.css', import.meta.url), 'utf8');
    const sql = readFileSync(new URL(
      '../../../invitation-service/prisma/migrations/20261203185000_minang_cover_photographs/migration.sql',
      import.meta.url,
    ), 'utf8');
    expect(css).toContain(`/storefront/${photo}?v=minang-cover-1`);
    expect(sql).toContain(`/storefront/${photo}?v=minang-cover-1`);
  });
});
