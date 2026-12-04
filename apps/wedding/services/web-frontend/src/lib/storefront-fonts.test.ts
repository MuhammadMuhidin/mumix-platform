import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('loads storefront fonts locally and ships the original licensed font assets', () => {
  const source = readFileSync(new URL('./storefront-fonts.ts', import.meta.url), 'utf8');
  expect(source).toContain("from 'next/font/local'");
  expect(source).not.toContain('next/font/google');
  expect(source).toContain('--font-mumix-display');
  expect(source).toContain('--font-mumix-body');
  const assets = [
    ['dm-sans-variable.ttf', 'c672f98060af9b2c85fca704ebd5ad9a8717c1df'],
    ['lora-variable.ttf', 'ee1914c3746140523de2940d267ec2215bd85d5b'],
    ['lora-italic-variable.ttf', 'e973ccf7e5c69a831090c729a0dc2c592f42f4cc'],
  ] as const;
  for (const [name, sha] of assets) {
    const bytes = readFileSync(new URL('./fonts/' + name, import.meta.url));
    expect(source).toContain('./fonts/' + name);
    expect(bytes.subarray(0, 4).toString('hex')).toBe('00010000');
    expect(createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex')).toBe(sha);
  }
  for (const name of ['DM-Sans-OFL.txt', 'Lora-OFL.txt']) {
    expect(readFileSync(new URL('./fonts/' + name, import.meta.url), 'utf8')).toContain('SIL OPEN FONT LICENSE');
  }
});
