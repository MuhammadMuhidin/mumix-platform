import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicPaths, site } from '../src/seo/site.mjs';

test('Landing exposes one canonical hub URL with complete social and icon metadata', () => {
  assert.deepEqual(publicPaths, ['/']);
  const source = readFileSync('src/pages/index.astro', 'utf8');
  assert.match(source, /link rel="canonical" href=\{canonical\}/);
  assert.match(source, /link rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(source, /link rel="apple-touch-icon"/);
  assert.match(source, /property="og:image"/);
  assert.match(source, /name="twitter:card" content="summary_large_image"/);
  assert.match(source, /application\/ld\+json/);
});

test('Landing generates robots.txt and sitemap.xml for the hub host', () => {
  const robots = readFileSync('src/pages/robots.txt.ts', 'utf8');
  const sitemap = readFileSync('src/pages/sitemap.xml.ts', 'utf8');
  assert.match(robots, /Sitemap: \$\{site\.baseUrl\}\/sitemap\.xml/);
  assert.match(sitemap, /publicPaths/);
  assert.equal(site.baseUrl, 'https://www.mumix.biz.id');
});

test('Landing manifest and favicon are complete', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  assert.equal(manifest.name, 'MUMIX');
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'));
  const ico = readFileSync('public/favicon.ico');
  assert.equal(ico.readUInt16LE(4), 3);
  assert.equal(readFileSync('public/apple-touch-icon.png').readUInt32BE(16), 180);
});
