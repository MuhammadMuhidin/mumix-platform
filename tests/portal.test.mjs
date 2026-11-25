import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
test('portal advertises only active Wedding and no inactive product links', () => {
  assert.match(html, /<title>Mumix —/);
  assert.match(html, /href="https:\/\/wedding\.mumix\.biz\.id\//);
  assert.match(html, /Mumix <em>Edu<\/em>/);
  assert.match(html, /Mumix <em>Cash<\/em>/);
  assert.equal((html.match(/>Coming Soon</g) || []).length, 2);
  assert.doesNotMatch(html, /href="https?:\/\/(edu|cash)\.mumix\.biz\.id/);
  assert.doesNotMatch(html, /Mumix Store/);
});
test('portal references local artwork', () => {
  for (const path of ['blossom.svg', 'wedding-illustration.svg', 'favicon.svg']) {
    assert.match(html, new RegExp('/assets/' + path.replace('.', '\\.')));
    assert.ok(readFileSync(new URL('../dist/assets/' + path, import.meta.url)).length > 0);
  }
});

test('header and footer show MUMIX PLATFORM without trailing punctuation', () => {
  const brands = [...html.matchAll(/<a\b[^>]*class="brand"[^>]*>(.*?)<\/a>/gs)];
  assert.equal(brands.length, 2);
  for (const brand of brands) assert.equal(brand[1].trim(), 'MUMIX PLATFORM');
});
