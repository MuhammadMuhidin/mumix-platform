import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const response = await page.goto('http://127.0.0.1:3180/', { waitUntil: 'networkidle' });
    assert.equal(response.status(), 200);
    assert.match(await page.title(), /Mumix/);
    const products = {cash:'Kas', order:'Resto', booking:'Reservasi', kos:'Kos', laundry:'Laundry', absen:'Absen'};
    assert.equal(await page.locator('[data-product-card]').count(), Object.keys(products).length);
    for (const [product,name] of Object.entries(products)) {
      const card = page.locator('[data-product-card="' + product + '"]');
      assert.equal(await card.count(), 1, product);
      assert.equal(await card.locator('h3').textContent(), 'Mumix '+name);
      assert.ok(await card.locator('a').isVisible(), product);
      assert.equal(await card.locator('a').getAttribute('href'), 'https://' + product + '.mumix.biz.id/');
    }
    assert.equal(await page.locator('footer').count(), 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow');
    await page.locator('nav[aria-label="Navigasi utama"] a[href="#produk"]').click();
    assert.equal(new URL(page.url()).hash, '#produk');
    assert.deepEqual(errors, []);
    const missing = await page.goto('http://127.0.0.1:3180/missing-page');
    assert.equal(missing.status(), 404);
    await page.close();
    console.log('Landing Playwright passed: ' + viewport.width + 'x' + viewport.height);
  }
} finally {
  await browser.close();
}
