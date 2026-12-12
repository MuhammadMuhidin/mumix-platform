import { expect, test, type Locator } from '@playwright/test';

// Next.js assigns the local font aliases at build time.
async function expectStorefrontFont(element: Locator, kind: 'display' | 'body') {
  const font = await element.evaluate((node, variable) => {
    const style = getComputedStyle(node);
    const family = (value: string) => value.split(',')[0].trim().replace(/["']/g, '');
    const expected = family(style.getPropertyValue(variable));
    const loaded = Array.from(document.fonts).some(face => family(face.family) === expected && face.status === 'loaded');
    return { expected, actual: family(style.fontFamily), loaded };
  }, '--font-mumix-' + kind);
  expect(font.expected).toBeTruthy();
  expect(font.actual).toBe(font.expected);
  expect(font.loaded).toBe(true);
}

for (const width of [320, 390, 1280]) {
  test(`storefront uses Lora and DM Sans at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const path of ['/', '/collections', '/cart']) {
      await page.goto(path);
      const heading = page.locator('.mumix-page h1').first();
      const brand = page.locator('.mumix-store-navigation .mumix-brand');
      await expect(heading).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await expectStorefrontFont(heading, 'display');
      await expect(brand).toHaveCSS('font-family', /system-ui/i);
      await expect(brand.locator('.mumix-unified-mark')).toBeVisible();
      await expectStorefrontFont(page.locator('.mumix-page').first(), 'body');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (width <= 390 && path !== '/') {
        expect(await heading.evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeLessThanOrEqual(40);
      }
      if (path === '/collections') {
        const title = page.locator('.mumix-catalog-grid h2').first();
        await expectStorefrontFont(title, 'display');
        if (width <= 390) expect(await title.evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeLessThanOrEqual(22);
      }
    }
    await page.goto('/login');
    const loginHeading = page.locator('.mumix-auth-card h1');
    await expect(loginHeading).toHaveText('Masuk ke akun');
    await expect(loginHeading).toHaveCSS('font-family', /system-ui/i);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goto('/demo/botanical');
    await expect(page.locator('.mumix-page, .mumix-store-navigation')).toHaveCount(0);
  });
}
