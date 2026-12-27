const assert = require("node:assert/strict");
const { chromium } = require("../../apps/cash/node_modules/@playwright/test");

(async () => {
  const origin = new URL(process.env.LANDING_TEST_ORIGIN);
  assert.equal(origin.protocol, "http:");
  assert.equal(origin.hostname, "127.0.0.1");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const response = await page.goto(origin.href);
    assert.equal(response.status(), 200);
    assert.ok(await page.title());
    for (const product of ["cash", "order", "booking", "kos", "laundry", "absen"]) {
      assert.equal(await page.locator(`a[href="https://${product}.mumix.biz.id/"]`).count() > 0, true);
    }
    const health = await page.request.get(new URL("/healthz", origin).href);
    assert.equal(health.status(), 200);
    await page.keyboard.press("Tab");
    assert.notEqual(await page.locator(":focus").count(), 0);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
