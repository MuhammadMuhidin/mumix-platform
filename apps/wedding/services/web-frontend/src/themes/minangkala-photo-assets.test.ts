import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const roles = ["cover","bride","groom","gallery","gallery-02","gallery-03","gallery-04","gallery-05","gallery-06"] as const;
const ids = ["d67b3368-f63c-42ce-8e26-9fd491d99984","13b1fdaf-e864-4e06-9995-fed1afaac326","b62c54a4-ced0-48f0-b987-d2662b50efd4","7d3f01a0-9c47-4c20-8e25-000000000002","7d3f01a0-9c47-4c20-8e25-000000000003","7d3f01a0-9c47-4c20-8e25-000000000004","7d3f01a0-9c47-4c20-8e25-000000000005","7d3f01a0-9c47-4c20-8e25-000000000006"];
const prefix = '/storefront/demo-id-2026-minangkala-';
const migration = readFileSync(new URL('../../../invitation-service/prisma/migrations/20261203223000_minangkala_demo_photo_set/migration.sql', import.meta.url), 'utf8');

describe('Minangkala exclusive DEMO photography', () => {
  it('requires nine distinct actual WebP files including the existing cover', () => {
    const hashes = new Set<string>();
    for (const role of roles) {
      const data = readFileSync(new URL('../../public' + prefix + role + '.webp', import.meta.url));
      expect(data.toString('ascii', 0, 4)).toBe('RIFF');
      expect(data.toString('ascii', 8, 12)).toBe('WEBP');
      expect(data.length).toBeGreaterThan(4000);
      const hash = createHash('sha256').update(data).digest('hex');
      expect(hashes.has(hash), role).toBe(false);
      hashes.add(hash);
    }
    expect(hashes.size).toBe(9);
  });
  it('maps only eight replacement photos without changing the existing cover or video', () => {
    roles.slice(1).forEach((role, index) => {
      expect(migration).toContain("'" + ids[index] + "', '" + prefix + role + ".webp?v=minangkala-photo-1'");
    });
    expect(migration).toContain('WHERE "themeId" = \'minangkala\'');
    expect(migration).not.toContain('606f8c13-26ae-4c23-8f08-48b4878b97cc');
    expect(migration).not.toContain('7d3f01a0-9c47-4c20-8e25-000000000007');
    expect(migration).not.toMatch(/UPDATE\s+"Invitation"/i);
  });
});
