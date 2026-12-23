import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:3180/';
const products = { cash: 'Kas', order: 'Resto', booking: 'Reservasi', kos: 'Kos', laundry: 'Laundry', absen: 'Absen' };
const viewports = [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 640 }];
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });

function colorChannels(color) {
  assert.match(color, /^rgb\(/, 'Expected an opaque button color');
  return color.match(/\d+/g).map(Number);
}

function luminance(channels) {
  return channels
    .map((value) => value / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
}

async function assertReadable(link) {
  const [foreground, background] = await link.evaluate(element => {
    const style = getComputedStyle(element);
    return [style.color, style.backgroundColor];
  });
  const levels = [luminance(colorChannels(foreground)), luminance(colorChannels(background))];
  assert.ok((Math.max(...levels) + 0.05) / (Math.min(...levels) + 0.05) >= 4.5, await link.textContent());
}

try {
  for (const viewport of viewports) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // Check the actual anchor navigation locally, without contacting any product deployment.
    await page.route(/^https:\/\/(cash|order|booking|kos|laundry|absen)\.mumix\.biz\.id\/$/, route =>
      route.fulfill({ contentType: 'text/plain', body: 'Product fixture' }));
    const response = await page.goto(origin, { waitUntil: 'networkidle' });
    assert.equal(response.status(), 200);
    assert.match(await page.title(), /Mumix/);
    assert.equal(await page.locator('[data-product-card]').count(), Object.keys(products).length);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow');
    assert.equal(await page.locator('footer').count(), 1);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#main');
    await page.locator('nav[aria-label="Navigasi utama"] a[href="#produk"]').click();
    assert.equal(new URL(page.url()).hash, '#produk');
    for (const [product, name] of Object.entries(products)) {
      const card = page.locator('[data-product-card="' + product + '"]');
      const link = card.getByRole('link', { name: 'Buka Mumix ' + name });
      const target = 'https://' + product + '.mumix.biz.id/';
      assert.equal(await card.count(), 1, product);
      assert.equal(await card.locator('h3').textContent(), 'Mumix ' + name);
      assert.ok(await link.isVisible(), product);
      assert.equal(await link.getAttribute('href'), target);
      assert.equal(await card.locator('.preview-step').count(), 5);
      assert.equal(await card.locator('.preview-step').first().evaluate(el => getComputedStyle(el).animationName), 'none');
      await assertReadable(link);
      await link.hover();
      await assertReadable(link);
      await page.mouse.down();
      assert.ok(await link.evaluate(el => el.matches(':active')), product);
      await assertReadable(link);
      await Promise.all([page.waitForURL(target), page.mouse.up()]);
      await page.goBack({ waitUntil: 'domcontentloaded' });
    }
    assert.deepEqual(errors, []);
    const missing = await page.goto(new URL('missing-page', origin).href);
    assert.equal(missing.status(), 404);
    await page.close();
    console.log('Landing Playwright passed: ' + viewport.width + 'x' + viewport.height);
  }

  const page = await browser.newPage({ viewport: viewports[0], reducedMotion: 'no-preference' });
  await page.goto(origin, { waitUntil: 'networkidle' });
  for (const [product] of Object.entries(products)) {
    const card = page.locator('[data-product-card="' + product + '"]');
    await card.scrollIntoViewIfNeeded();
    await page.waitForFunction(id => {
      const card = document.querySelector('[data-product-card="' + id + '"]');
      return !card.classList.contains('will-reveal') || card.classList.contains('is-revealed');
    }, product);
    const steps = await card.locator('.preview-step').evaluateAll(elements =>
      elements.map(el => {
        const { animationName, animationDuration, animationDelay, animationIterationCount } = getComputedStyle(el);
        return [animationName, animationDuration, animationDelay, animationIterationCount];
      }));
    assert.deepEqual(steps, ['0s', '0.06s', '0.12s', '0.18s', '0.24s'].map(delay => ['preview-enter', '0.2s', delay, '1']), product);
  }
  await page.close();
} finally {
  await browser.close();
}
