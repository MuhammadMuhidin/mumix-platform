import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
test('portal provides active links to all six products', () => {
  assert.match(html, /<title>Mumix —/);
  assert.doesNotMatch(html, />Buka Kas /);
  assert.equal((html.match(/href="https:\/\/(cash|order|booking|kos|laundry|absen)\.mumix\.biz\.id\/"/g) ?? []).length, 6);
  assert.match(html, /<svg\b[^>]*class="preview-svg cash-preview"/);
  assert.match(html, />Catat arus kas<\/text>[\s\S]*>Pilih dan bayar tagihan<\/text>[\s\S]*>Saldo bertambah<\/text>[\s\S]*>Buat laporan<\/text>[\s\S]*>Publikasikan laporan<\/text>/);
  assert.match(html, />Rp4\.250\.000<\/text>/);
  assert.doesNotMatch(html, /preview-pause|preview-control/);
  assert.match(html, /Mumix <em>Kas<\/em>/);
  assert.doesNotMatch(html, /\bEdu\b|Coming Soon|Segera hadir|Tersedia sekarang|Siap digunakan/);
  assert.match(html, /href="https:\/\/cash\.mumix\.biz\.id\/"[^>]*>Buka Mumix Kas /);
  assert.doesNotMatch(html, /Mumix Store/);
});
test('portal references local artwork', () => {
  for (const path of ['favicon.svg']) {
    assert.match(html, new RegExp('/assets/' + path.replace('.', '\\.')));
    assert.ok(readFileSync(new URL('../dist/assets/' + path, import.meta.url)).length > 0);
  }
});

test('header retains MUMIX branding and footer displays the shared contacts and copyright', () => {
  assert.match(html, /class="mumix-unified-word">MUMIX<\/span>/);
  const footer = html.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/)?.[0];
  assert.ok(footer);
  assert.match(footer, /class="mumix-ecosystem-footer"/);
  assert.match(footer, /href="https:\/\/www\.mumix\.biz\.id\/"[^>]*><span>© 2022–<span data-mumix-copyright-year(?:="")?>\d{4}<\/span> MUMIX<\/span><\/a>/);
  const whatsapp = footer.match(/<a\b[^>]*href="https:\/\/wa\.me\/6288808309366"[^>]*>/)?.[0];
  assert.ok(whatsapp);
  assert.match(whatsapp, /target="_blank"/);
  assert.match(whatsapp, /rel="noopener noreferrer"/);
  assert.match(footer, /href="mailto:cs\.mumix@gmail\.com"/);
  assert.match(footer, /<span>WhatsApp<\/span>/);
  assert.match(footer, /<span>Email<\/span>/);
  assert.doesNotMatch(footer, />\s*(?:\+6288808309366|cs\.mumix@gmail\.com)\s*</);
  assert.match(footer, /Indonesia/);
  assert.match(footer, /© 2022–<span data-mumix-copyright-year(?:="")?>\d{4}<\/span> MUMIX/);
  assert.equal((footer.match(/<a\b/g) ?? []).length, 3);
  assert.doesNotMatch(footer, /<nav\b|Privasi|Syarat/);
  for (const section of ['produk', 'tentang']) {
    assert.equal((html.match(new RegExp('href="#' + section + '"', 'g')) ?? []).length, 1);
  }
});

test('Kas product displays animated phone artwork and the short brand caption', () => {
  assert.match(html, /class="cash-product-preview"/);
  assert.match(html, /<svg\b[^>]*class="cash-phone"/);
  assert.match(html, /class="photo-caption">MUMIX KAS\s*</);
  assert.doesNotMatch(html, /MUMIX KAS · ILUSTRASI/);
});

test('Resto and Reservasi have active links and workflow artwork',()=>{for(const product of ['order','booking']){assert.ok(html.includes('href="https://'+product+'.mumix.biz.id/"'));assert.ok(html.includes('data-product-card="'+product+'"'));}assert.equal((html.match(/workflow-preview/g)??[]).length,2);assert.match(html,/Pindai QR meja[\s\S]*Bayar di kasir[\s\S]*Laporan penjualan/);assert.match(html,/Pilih layanan[\s\S]*Kirim reservasi[\s\S]*Lihat status/);});

test('all product cards use their canonical brand accent and one direct CTA', () => {
  const css = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
  const brand = readFileSync(new URL('../src/styles/brand.css', import.meta.url), 'utf8');
  for (const product of ['cash', 'order', 'booking', 'kos', 'laundry', 'absen']) {
    const canonical = brand.match(new RegExp('data-product="' + product + '"\\]\\{--mumix-brand-accent:(#[0-9a-f]{6})'))?.[1];
    assert.ok(canonical, product);
    assert.ok(css.includes('[data-product-card="' + product + '"], .hero-tile-' + product + ' { --portal-accent: ' + canonical + ';'), product);
    const card = html.match(new RegExp('<article[^>]*data-product-card="' + product + '"[^>]*>[\\s\\S]*?</article>'))?.[0];
    assert.ok(card, product);
    assert.equal((card.match(/<a\b/g) ?? []).length, 1, product);
    assert.ok(card.includes('href="https://' + product + '.mumix.biz.id/"'), product);
  }
  assert.match(css, /\.featured\[data-product-card\] \.feature-copy h3 em,?[\s\S]*?color: var\(--portal-accent\)/);
  assert.ok(css.includes('.featured[data-product-card] .primary { background: var(--portal-accent); color: #fff;'));
});

test('landing uses canonical product header and one responsive navigation', () => {
  const header = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0];
  assert.ok(header);
  assert.match(header, /class="mumix-unified-header" data-product="landing"/);
  assert.match(header, /class="mumix-brand-inner"/);
  assert.match(header, /class="mumix-unified-mark"/);
  assert.match(header, /class="mumix-product-nav"/);
  assert.equal((header.match(/<nav\b/g) ?? []).length, 1);
  assert.equal((header.match(/<svg\b/g) ?? []).length, 4);
  assert.match(header, /href="#beranda" aria-current="page"/);
  assert.match(header, /<span>Beranda<\/span>/);
  assert.match(header, /<span>Produk<\/span>/);
  assert.match(header, /<span>Tentang<\/span>/);
  assert.doesNotMatch(header, /href="\/login"|site-header/);
  const css = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.site-header/);
});

test('scroll navigation is loaded externally and all anchors resolve', () => {
  for (const id of ['beranda', 'produk', 'tentang']) {
    assert.match(html, new RegExp('<section\\b[^>]*id="' + id + '"'));
    assert.equal((html.match(new RegExp('href="#' + id + '"', 'g')) ?? []).length, 1);
  }
  assert.match(html, /<script\b[^>]*src="\/assets\/landing-navigation\.js\?v=2"/);
  assert.ok(readFileSync(new URL('../dist/assets/landing-navigation.js', import.meta.url)).length > 0);
});


test('static catalogue does not require a legacy media loader', () => {
  assert.doesNotMatch(html, /data-mumix-media|landing-media\.js/);
});


test('static landing loads the external copyright updater under its existing CSP', () => {
  assert.match(html, /<script\b[^>]*src="\/assets\/landing-copyright\.js\?v=1"/);
  for (const asset of ['landing-copyright.js', 'copyright-year.js']) {
    assert.ok(readFileSync(new URL('../dist/assets/' + asset, import.meta.url)).length > 0);
  }
});

test('retired product is absent from the rendered catalogue and assets', () => {
  assert.doesNotMatch(html, /wedding|undangan pernikahan|blossom\.svg/i);
  assert.equal((html.match(/data-product-card=/g) ?? []).length, 3);
});


test('new public names retain existing product links', () => {
  for (const [id, name] of [['cash', 'Kas'], ['order', 'Resto'], ['booking', 'Reservasi']]) {
    assert.ok(html.includes('Mumix <em>' + name + '</em>'), name);
    assert.ok(html.includes('href="https://' + id + '.mumix.biz.id/"'), id);
    assert.ok(html.includes('Buka Mumix ' + name), name);
  }
});
