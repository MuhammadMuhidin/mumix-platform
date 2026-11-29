import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
test('portal provides active links to Wedding and Cash', () => {
  assert.match(html, /<title>Mumix —/);
  assert.match(html, /href="https:\/\/wedding\.mumix\.biz\.id\//);
  assert.doesNotMatch(html, />Buka (Wedding|Cash) /);
  assert.equal((html.match(/href="https:\/\/(wedding|cash)\.mumix\.biz\.id\/"/g) ?? []).length, 2);
  assert.match(html, /<svg\b[^>]*class="preview-svg cash-preview"/);
  assert.match(html, />Pilih tema<\/text>[\s\S]*>Isi data<\/text>[\s\S]*>Bagikan undangan<\/text>[\s\S]*>Tamu pilih Hadir<\/text>/);
  assert.match(html, />Catat arus kas<\/text>[\s\S]*>Pilih dan bayar tagihan<\/text>[\s\S]*>Saldo bertambah<\/text>[\s\S]*>Buat laporan<\/text>[\s\S]*>Publikasikan laporan<\/text>/);
  assert.match(html, />Rp4\.250\.000<\/text>/);
  assert.doesNotMatch(html, /preview-pause|preview-control/);
  assert.match(html, /Mumix <em>Cash<\/em>/);
  assert.doesNotMatch(html, /\bEdu\b|Coming Soon|Segera hadir|Tersedia sekarang|Siap digunakan/);
  assert.match(html, /href="https:\/\/cash\.mumix\.biz\.id\/"[^>]*>Buka Mumix Cash /);
  assert.doesNotMatch(html, /Mumix Store/);
});
test('portal references local artwork', () => {
  for (const path of ['blossom.svg', 'wedding-illustration.svg', 'favicon.svg']) {
    assert.match(html, new RegExp('/assets/' + path.replace('.', '\\.')));
    assert.ok(readFileSync(new URL('../dist/assets/' + path, import.meta.url)).length > 0);
  }
});

test('header and footer show MUMIX without trailing punctuation', () => {
  const brands = [...html.matchAll(/<a\b[^>]*class="brand"[^>]*>(.*?)<\/a>/gs)];
  assert.equal(brands.length, 2);
  for (const brand of brands) assert.equal(brand[1].trim(), 'MUMIX');
});

test('Cash product displays animated phone artwork and the short brand caption', () => {
  assert.match(html, /class="cash-product-preview"/);
  assert.match(html, /<svg\b[^>]*class="cash-phone"/);
  assert.match(html, /class="photo-caption">MUMIX CASH\s*</);
  assert.doesNotMatch(html, /MUMIX CASH · ILUSTRASI/);
});
