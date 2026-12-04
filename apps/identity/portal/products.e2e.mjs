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

test('central portal: four customer sessions coexist with admin SSO and global logout', { timeout: 300_000 }, async t => {
  assert.equal(process.env.IDENTITY_TEST_ONLY, 'disposable');
  const fixturePath = process.env.IDENTITY_TEST_PRODUCT_FIXTURE;
  assert(fixturePath && process.env.IDENTITY_TEST_CHROMIUM);
  assert.equal(statSync(fixturePath).mode & 0o777, 0o600);
  const { admin, bookingOwner, cashCustomer, orderOwner, weddingCustomer } = JSON.parse(readFileSync(fixturePath, 'utf8'));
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
    const customers=[
      {name:'booking',account:bookingOwner,field:'username',login:'/login',cookie:'mumix_booking_session'},
      {name:'cash',account:cashCustomer,field:'email',login:'/login',cookie:'__Host-cash-session'},
      {name:'order',account:orderOwner,field:'username',login:'/login',cookie:'__Host-order-session'},
      {name:'wedding',account:weddingCustomer,field:'email',login:'/dashboard/login',cookie:'wedding_session'},
    ];
    const customerCookies=new Map();
    for(const customer of customers){
      const origin='https://'+customer.name+'.mumix.biz.id';
      await page.goto(origin+customer.login,{waitUntil:'domcontentloaded'});
      await fill('input[name='+customer.field+']',customer.account[customer.field]);
      await fill('input[name=password]',customer.account.password);
      await page.locator('form').getByRole('button',{name:'Masuk',exact:true}).click();
      await page.waitForURL(u=>u.origin===origin&&u.pathname==='/dashboard');
      const cookie=(await context.cookies(origin)).find(c=>c.name===customer.cookie);
      assert(cookie,'Missing customer session: '+customer.name);
      customerCookies.set(customer.name,cookie.value);
    }
    async function assertCustomers(){
      for(const customer of customers){
        const origin='https://'+customer.name+'.mumix.biz.id';
        const cookie=(await context.cookies(origin)).find(c=>c.name===customer.cookie);
        assert.equal(cookie?.value,customerCookies.get(customer.name),'Customer session changed: '+customer.name);
        await page.goto(origin+'/dashboard',{waitUntil:'domcontentloaded'});
        await page.waitForURL(u=>u.origin===origin&&u.pathname==='/dashboard'&&!u.searchParams.has('area'));
        assert.equal(await page.locator('a[href="https://auth.mumix.biz.id/portal"]').count(),0,'Customer saw admin portal');
      }
    }
    await page.goto('https://'+identityHost+'/portal',{waitUntil:'domcontentloaded'});
    await fill('#username',admin.username);
    await fill('#password',admin.password);
    await page.locator('#kc-login').click();
    await page.locator('#otp').waitFor();
    const remaining=30-Date.now()/1000%30;
    if(remaining<5)await new Promise(r=>setTimeout(r,(remaining+1)*1000));
    await fill('#otp',totp(admin.totp,Math.floor(Date.now()/30000)));
    await page.locator('#kc-login').click();
    await page.waitForURL(u=>u.hostname===identityHost&&u.pathname==='/portal/callback');
    await page.getByRole('heading',{name:'MUMIX Admin',exact:true}).waitFor();
    for(const [index,product] of products.entries())
      assert.equal(await page.locator('a[href="'+productOrigins[index]+product.dashboard+'"]').count(),1,'Missing portal product link');


    for (const [index, product] of products.entries()) {
      const origin = productOrigins[index];
      // Exercise the protected dashboard entry, matching the central portal.
      await page.goto(origin + product.dashboard);
      // No password or OTP input after the initial portal MFA.
      await page.waitForURL(url => url.origin === origin && url.pathname + url.search === product.dashboard);
      const dashboard = await page.reload();
      assert(dashboard?.ok(), 'Admin dashboard did not load in ' + product.name);
      assert.equal(new URL(page.url()).origin, origin);
      assert(await page.locator('a[href="https://auth.mumix.biz.id/portal"]').count() > 0, 'Missing admin portal return link');
      const cookie = (await context.cookies(origin)).find(c => c.name === product.cookie);
      assert(cookie?.secure && cookie.httpOnly, 'Expected protected admin cookie in ' + product.name);
      assert.equal(cookie.domain, new URL(origin).hostname);
      assert(cookie.expires <= Date.now() / 1000 + 305);
    }
    await assertCustomers();

    for (const [index, product] of products.entries()) {
      const active=(await context.cookies(productOrigins[index])).find(c=>c.name===product.cookie);
      assert(active && active.expires>Date.now()/1000+30, "Admin cookie expired before logout test: "+product.name);
    }
    await page.goto(booking + products[0].dashboard,{waitUntil:"domcontentloaded"});
    await page.locator('summary[aria-label="Buka menu akun"]').click();
    await page.getByRole('button', { name: 'Keluar', exact: true }).click();
    await page.waitForURL(url => url.hostname === identityHost
      || url.origin === booking && (url.pathname === '/login' || url.pathname === '/dashboard' && !url.search));
    if (new URL(page.url()).hostname === identityHost) {
      const confirm=page.locator('#kc-logout');
      const visible=await confirm.waitFor({state:"visible",timeout:5000}).then(()=>true).catch(()=>false);
      if(visible)await confirm.click();
      else assert.notEqual(new URL(page.url()).hostname,identityHost,"Logout confirmation did not complete");
    }
    await page.waitForURL(url => url.origin === booking && url.pathname.startsWith('/login')
      || url.origin === booking && url.pathname === '/dashboard' && !url.search,{waitUntil:'domcontentloaded'});

    for (const [index, product] of products.entries()) {
      const probe = await context.newPage();
      const response = await probe.goto(productOrigins[index] + product.dashboard,{waitUntil:'domcontentloaded'});
      const destination = new URL(probe.url());
      const ownerWorkspace = product.name === 'booking' && destination.origin === booking
        && destination.pathname === '/dashboard' && !destination.searchParams.has('area')
        && await probe.locator('[data-booking-panel="operasional"]').isVisible();
      const denied = response?.status() === 401 || response?.status() === 403;
      const loginRequired=destination.hostname===identityHost&&await probe.locator('#username').isVisible();
      assert(loginRequired || denied || ownerWorkspace,
        'Admin session still available after logout: '+product.name);
      await probe.close();
    }
    await assertCustomers();
  } finally {
    await context.close();
  }
});
