import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import robots from '../../src/app/robots.js';
import sitemap from '../../src/app/sitemap.js';
import { legacyHostRedirect } from '../../src/seo/legacy-host.mjs';
import { privateHeaders, assetHeaders } from '../../src/seo/headers.mjs';
import { pageMetadata, pages, publicPaths, site } from '../../src/seo/site.mjs';

test('three public pages have unique, indexable, self-referencing metadata', () => {
  assert.deepEqual(publicPaths, ['/', '/paket', '/faq']);
  assert.equal(new Set(Object.values(pages).map((page) => page.title)).size, 3);
  for (const path of publicPaths) {
    const metadata = pageMetadata(path);
    assert.equal(metadata.robots.index, true);
    assert.equal(metadata.robots.follow, true);
    assert.equal(metadata.alternates.canonical, path);
    assert.equal(metadata.openGraph.url, new URL(path, site.baseUrl).href);
  }
});

test('robots and sitemap expose only the public pages', () => {
  assert.equal(robots().sitemap, `${site.baseUrl}/sitemap.xml`);
  assert.deepEqual(robots().rules[0].allow, '/');
  assert.deepEqual(sitemap().map((entry) => entry.url), publicPaths.map((path) => new URL(path, site.baseUrl).href));
  assert.ok(!sitemap().some((entry) => /login|dashboard|api|status/.test(entry.url)));
});

test('manifest and favicon assets are complete', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  assert.equal(manifest.name, site.name);
  assert.ok(manifest.icons.some((icon: { sizes: string; purpose?: string }) => icon.sizes === '192x192'));
  assert.ok(manifest.icons.some((icon: { sizes: string; purpose?: string }) => icon.sizes === '512x512'));
  assert.ok(manifest.icons.some((icon: { sizes: string; purpose?: string }) => icon.sizes === '512x512' && icon.purpose === 'maskable'));
  const ico = readFileSync('public/favicon.ico');
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 3);
  for (const size of [48, 192, 512]) {
    const png = readFileSync(`public/icons/icon-${size}.png`);
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
  assert.equal(readFileSync('public/apple-touch-icon.png').readUInt32BE(16), 180);
});

test('private routes carry noindex while public assets stay cacheable', () => {
  for (const path of ['/login', '/dashboard', '/api/:path*']) {
    const entry = privateHeaders.find((item) => item.source === path);
    assert.ok(entry, `missing private header rule for ${path}`);
    assert.ok(entry.headers.some((header) => header.key === 'X-Robots-Tag' && header.value === 'noindex, nofollow'));
    assert.ok(entry.headers.some((header) => header.key === 'Cache-Control' && header.value === 'private, no-store'));
  }
  for (const entry of assetHeaders) {
    assert.ok(entry.headers.every((header) => header.key !== 'X-Robots-Tag'));
    assert.ok(entry.headers.some((header) => header.key === 'Cache-Control' && header.value.startsWith('public,')));
  }
});

test('legacy host redirects permanently to the canonical host', () => {
  const target = legacyHostRedirect('https://order.mumix.biz.id/login?next=%2Fdashboard', 'order.mumix.biz.id', site.baseUrl, ['order.mumix.biz.id']);
  assert.equal(target, new URL('/login?next=%2Fdashboard', site.baseUrl).href);
  assert.equal(target.startsWith('https://'), true);
  assert.equal(legacyHostRedirect('https://order.mumix.biz.id/login?next=%2Fdashboard', 'www.order.mumix.biz.id', site.baseUrl, ['order.mumix.biz.id', 'www.order.mumix.biz.id']), target);
  assert.equal(legacyHostRedirect('https://' + new URL(site.baseUrl).hostname + '/', new URL(site.baseUrl).hostname, site.baseUrl, ['order.mumix.biz.id']), null);
});
