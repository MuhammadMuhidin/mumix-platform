import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { totp } from './test-totp.mjs';

const identityHost = 'auth.mumix.biz.id';
const products = [
  { name: 'booking', dashboard: '/dashboard?area=admin', cookie: '__Host-mumix-booking-admin' },
  { name: 'order', dashboard: '/admin', cookie: '__Host-mumix-order-admin' },
  { name: 'cash', dashboard: '/admin', cookie: '__Host-mumix-cash-admin' },
  { name: 'wedding', dashboard: '/admin', cookie: '__Host-mumix-wedding-admin' },
];

test('product sessions coexist with a Booking owner session and are revoked globally', { timeout: 180_000 }, async t => {
  assert.equal(process.env.IDENTITY_TEST_ONLY, 'disposable');
  const fixturePath = process.env.IDENTITY_TEST_PRODUCT_FIXTURE;
  assert(fixturePath && process.env.IDENTITY_TEST_CHROMIUM);
  assert.equal(statSync(fixturePath).mode & 0o777, 0o600);
  const { admin, bookingOwner } = JSON.parse(readFileSync(fixturePath, 'utf8'));
  const port = Number(process.env.IDENTITY_TEST_PROXY_PORT);
  assert(Number.isInteger(port) && port > 1024 && port <= 65535);
  const productOrigins = products.map(p => 'https://' + p.name + '.mumix.biz.id');
  const origins = new Set(['https://' + identityHost, ...productOrigins]);
  const rules = [...origins].map(origin => `MAP ${new URL(origin).hostname}:443 127.0.0.1:${port}`);
  const browser = await chromium.launch({
    executablePath: process.env.IDENTITY_TEST_CHROMIUM,
    args: ['--no-proxy-server', '--host-resolver-rules=' + [...rules, 'MAP * ~NOTFOUND'].join(', ')],
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', route => {
    return origins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const booking = productOrigins[0];

  async function fill(selector, value) {
    try {
      await page.locator(selector).fill(value);
    } catch {
      throw new Error('Could not fill the synthetic login form');
    }
  }

  try {
    // Customer entry points remain separate from admin SSO, even with SSO enabled.
    for (const origin of productOrigins) {
      const customerLogin = origin + (origin.includes('wedding.') ? '/dashboard/login' : '/login');
      await page.goto(customerLogin);
      assert.equal(await page.locator('a[href*="/api/admin/sso/start"]').count(), 0, 'Admin CTA in customer login');
      assert(await page.locator('input[name=password]').isVisible(), 'Missing customer password form');
    }
    await page.goto(booking + '/login');
    await fill('input[name=username]', bookingOwner.username);
    await fill('input[name=password]', bookingOwner.password);
    await page.locator('form').getByRole('button', { name: 'Masuk', exact: true }).click();
    await page.waitForURL(url => url.origin === booking && url.pathname === '/dashboard');
    const ownerCookie = (await context.cookies(booking)).find(c => c.name === 'mumix_booking_session');
    assert(ownerCookie, 'Missing Booking owner session');

    for (const [index, product] of products.entries()) {
      const origin = productOrigins[index];
      // Exercise the protected dashboard entry, matching the central portal.
      await page.goto(origin + product.dashboard);
      if (index === 0) {
        await fill('#username', admin.username);
        await fill('#password', admin.password);
        await page.locator('#kc-login').click();
        await fill('#otp', totp(admin.totp, Math.floor(Date.now() / 30_000)));
        await page.locator('#kc-login').click();
      }
      await page.waitForURL(url => url.origin === origin && url.pathname + url.search === product.dashboard);
      const dashboard = await page.reload();
      assert(dashboard?.ok(), 'Admin dashboard did not load in ' + product.name);
      assert.equal(new URL(page.url()).origin, origin);
      assert(await page.getByRole('link', {name:'Portal admin MUMIX', exact:true}).count() > 0, 'Missing admin portal return link');
      const cookie = (await context.cookies(origin)).find(c => c.name === product.cookie);
      assert(cookie?.secure && cookie.httpOnly, 'Expected protected admin cookie in ' + product.name);
      assert.equal(cookie.domain, new URL(origin).hostname);
      assert(cookie.expires <= Date.now() / 1000 + 305);
    }
    const afterSso = (await context.cookies(booking)).find(c => c.name === ownerCookie.name);
    assert(afterSso?.value === ownerCookie.value, 'Booking owner session changed during admin SSO');

    await page.goto(booking + products[0].dashboard);
    await page.locator('summary[aria-label="Buka menu akun"]').click();
    await page.getByRole('button', { name: 'Keluar', exact: true }).click();
    await page.waitForURL(url => url.hostname === identityHost
      || url.origin === booking && (url.pathname === '/login' || url.pathname === '/dashboard' && !url.search));
    if (new URL(page.url()).hostname === identityHost) await page.locator('#kc-logout').click();
    await page.waitForURL(url => url.origin === booking && url.pathname.startsWith('/login')
      || url.origin === booking && url.pathname === '/dashboard' && !url.search);

    for (const [index, product] of products.entries()) {
      const probe = await context.newPage();
      const response = await probe.goto(productOrigins[index] + product.dashboard);
      const destination = new URL(probe.url());
      const ownerWorkspace = product.name === 'booking' && destination.origin === booking
        && destination.pathname === '/dashboard'
        && await probe.locator('[data-booking-panel="operasional"]').isVisible();
      await probe.close();
      const denied = response?.status() === 401 || response?.status() === 403;
      assert(destination.hostname === identityHost || denied || ownerWorkspace,
        `Expected admin denial in ${product.name}, received HTTP ${response?.status()} at ${destination.pathname}`);
    }
    await page.goto(booking + '/dashboard');
    assert.equal(new URL(page.url()).pathname, '/dashboard');
    const afterLogout = (await context.cookies(booking)).find(c => c.name === ownerCookie.name);
    assert(afterLogout?.value === ownerCookie.value, 'Global logout revoked the Booking owner session');
  } finally {
    await context.close();
  }
});
