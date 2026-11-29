const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright');
const urls = [process.env.BASELINE_URL, process.env.CANDIDATE_URL].map((value) => {
  const url = new URL(value);
  assert.equal(url.protocol, 'http:');
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(value, url.origin, 'Supply a loopback HTTP origin');
  return url.origin;
});
assert.notEqual(urls[0], urls[1]);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const savedHeaders = ['content-type', 'location', 'content-security-policy', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy'];
const routes = [
  ['/', 200], ['/healthz', 200], ['/assets/wedding-illustration.svg', 200],
  ['/assets/missing.svg', 404], ['/_astro/missing.css', 404], ['/demo/old?to=Nama%20Tamu', 308],
];
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-proxy-server','--disable-dev-shm-usage'] });
  try {
    for (const viewport of [{width:390,height:844},{width:1440,height:900}]) {
      const observations = [];
      for (const origin of urls) {
        const context = await browser.newContext({ viewport, reducedMotion: 'reduce', deviceScaleFactor: 1 });
        const page = await context.newPage();
        const localFailures = [];
        page.on('requestfailed', (request) => localFailures.push(request.url()));
        await page.goto(origin, {waitUntil:'networkidle'});
        await page.evaluate(() => document.fonts.ready.then(() => null));
        const screenshot = await page.screenshot({fullPage:true, animations:'disabled'});
        const fixture = await page.evaluate(() => ({ title:document.title, reduce:matchMedia('(prefers-reduced-motion: reduce)').matches,
          hrefs:[...document.querySelectorAll('a[href]')].map((link) => link.getAttribute('href')),
          unusableImages:[...document.images].filter((image) => !image.complete || image.naturalWidth === 0).length,
          width:document.documentElement.scrollWidth }));
        assert.ok(fixture.reduce);
        assert.equal(fixture.unusableImages, 0);
        assert.equal(fixture.width, viewport.width);
        assert.ok(fixture.hrefs.includes('https://wedding.mumix.biz.id/'));
        assert.ok(fixture.hrefs.includes('https://cash.mumix.biz.id/'));
        assert.deepEqual(localFailures, []);
        const keys = [];
        for (let index = 0; index < 8; index++) {
          await page.keyboard.press('Tab');
          keys.push(await page.evaluate(() => ({ tag: document.activeElement.tagName, label: document.activeElement.getAttribute('href') })));
        }
        assert.ok(keys.some(({tag}) => tag === 'A'));
        const responses = [];
        for (const [path, expected] of routes) {
          const response = await context.request.get(origin + path, {maxRedirects:0});
          assert.equal(response.status(), expected);
          const headers = Object.fromEntries(savedHeaders.map((key) => [key, response.headers()[key] ?? null]));
          if (expected === 308) assert.equal(headers.location, 'https://wedding.mumix.biz.id/demo/old?to=Nama%20Tamu');
          if (path === '/') {
            assert.match(headers['content-security-policy'], /default-src 'self'/);
            assert.equal(headers['x-frame-options'], 'DENY');
          }
          responses.push({path, status:response.status(), headers, body:hash(await response.body())});
        }
        observations.push({fixture, keys, responses, screenshot:hash(screenshot)});
        await context.close();
      }
      assert.deepEqual(observations[0], observations[1]);
      console.log(`${viewport.width}x${viewport.height} pixels, keyboard and ${routes.length} HTTP routes identical (${observations[1].screenshot})`);
    }
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
