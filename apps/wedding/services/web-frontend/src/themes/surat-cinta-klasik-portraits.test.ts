import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Read intrinsic dimensions of lossy, lossless, or extended WebP without a new dependency.
function dimensions(data: Buffer): [number, number] {
  if (data.toString('ascii', 0, 4) !== 'RIFF' || data.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Expected WebP');
  for (let offset = 12; offset + 8 <= data.length;) {
    const kind = data.toString('ascii', offset, offset + 4);
    const size = data.readUInt32LE(offset + 4);
    const p = offset + 8;
    if (p + size > data.length) throw new Error('Truncated WebP');
    if (kind === 'VP8X' && size >= 10) return [1 + data.readUIntLE(p + 4, 3), 1 + data.readUIntLE(p + 7, 3)];
    if (kind === 'VP8 ' && size >= 10 && data.readUIntLE(p + 3, 3) === 0x2a019d) return [data.readUInt16LE(p + 6) & 0x3fff, data.readUInt16LE(p + 8) & 0x3fff];
    if (kind === 'VP8L' && size >= 5 && data[p] === 0x2f) {
      const bits = data.readUInt32LE(p + 1);
      return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
    }
    offset = p + size + (size % 2);
  }
  throw new Error('WebP dimensions not found');
}

describe('Surat Cinta Klasik HD demo portraits', () => {
  it('requires two distinct, local portrait WebP files at least 1024 x 1536', () => {
    const hashes = new Set<string>();
    for (const role of ['bride', 'groom']) {
      const data = readFileSync(new URL('../../public/storefront/surat-cinta-klasik-' + role + '.webp', import.meta.url));
      const [width, height] = dimensions(data);
      expect(width, role).toBeGreaterThanOrEqual(1024);
      expect(height, role).toBeGreaterThanOrEqual(1536);
      expect(height, role).toBeGreaterThan(width);
      hashes.add(createHash('sha256').update(data).digest('hex'));
    }
    expect(hashes.size).toBe(2);
  });
});
