import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const themes = ["botanical","nocturne","velvet-rose","puspa-jawa","ivory-studio","azura"] as const;
const originalRoles = ['cover', 'bride', 'groom', 'gallery'] as const;
const additionalRoles = ['gallery-02', 'gallery-03', 'gallery-04', 'gallery-05', 'gallery-06'] as const;
const roles = [...originalRoles, ...additionalRoles] as const;
const prefix = '/storefront/demo-id-2026-';

describe('unique locally hosted Indonesian demo photo assets', () => {
  it('has 54 unique WebP images with no repeated photo payloads', () => {
    const digests = new Set<string>();
    for (const theme of themes) {
      for (const role of roles) {
        const data = readFileSync(new URL(`../../public/storefront/demo-id-2026-${theme}-${role}.webp`, import.meta.url));
        expect(data.toString('ascii', 0, 4)).toBe('RIFF');
        expect(data.toString('ascii', 8, 12)).toBe('WEBP');
        expect(data.length, `${theme}/${role}`).toBeGreaterThan(4_000);
        const digest = createHash('sha256').update(data).digest('hex');
        expect(digests.has(digest), `repeated image: ${theme}/${role}`).toBe(false);
        digests.add(digest);
      }
    }
    expect(digests.size).toBe(54);
  });

  it('maps all demo image roles through a migration without modifying LIVE media', () => {
    const migration = readFileSync(new URL(
      '../../../invitation-service/prisma/migrations/20261123210000_indonesian_demo_photo_assets/migration.sql',
      import.meta.url,
    ), 'utf8');
    for (const theme of themes) {
      expect(migration).toContain(`"themeId" = '${theme}'`);
      for (const role of originalRoles) {
        expect(migration).toContain(prefix + theme + '-' + role + '.webp');
      }
    }
    expect(migration).not.toMatch(/UPDATE\s+"Invitation"/i);
    const expansion = readFileSync(new URL(
      '../../../invitation-service/prisma/migrations/20261124120000_expand_demo_photo_gallery/migration.sql',
      import.meta.url,
    ), 'utf8');
    for (const theme of themes) expect(expansion).toContain(`'${theme}'`);
    for (const role of additionalRoles) expect(expansion).toContain(`-${role}.webp`);
    expect(expansion).toContain('"demoContent"');
    expect(expansion).toContain('"demoMedia"');
    expect(expansion).not.toMatch(/UPDATE\s+"Invitation"/i);
  });
});
