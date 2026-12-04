import { expect, test } from '@playwright/test';

async function expectLocalFont(element: import('@playwright/test').Locator, variable: string) {
  await expect.poll(() => element.evaluate(async (node, token) => {
    const style = getComputedStyle(node);
    const face = style.getPropertyValue(token).split(',')[0].trim().replace(/["']/g, '');
    const applied = style.fontFamily.split(',')[0].trim().replace(/["']/g, '');
    if (!face || face !== applied) return false;
    const loaded = await document.fonts.load(`16px "${face}"`);
    return loaded.some(font => font.status === 'loaded');
  }, variable)).toBe(true);
}

for (const width of [320, 390, 1280]) {
  test(`storefront uses Lora and DM Sans at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const path of ['/', '/collections', '/cart', '/login']) {
      await page.goto(path);
      const heading = page.locator('.mumix-page h1').first();
      const brand = page.locator('.mumix-store-navigation .mumix-brand');
      await expect(heading).toBeVisible();
      await expectLocalFont(heading, '--font-mumix-display');
      await expect(brand).toHaveCSS('font-family', /system-ui/i);
      await expect(brand.locator('.mumix-unified-mark')).toBeVisible();
      await expectLocalFont(page.locator('.mumix-page').first(), '--font-mumix-body');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (width <= 390 && path !== '/') {
        expect(await heading.evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeLessThanOrEqual(40);
      }
      if (path === '/collections') {
        const title = page.locator('.mumix-catalog-grid h2').first();
        await expectLocalFont(title, '--font-mumix-display');
        if (width <= 390) expect(await title.evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeLessThanOrEqual(22);
      }
    }
    await page.goto('/demo/botanical');
    await expect(page.locator('.mumix-page, .mumix-store-navigation')).toHaveCount(0);
  });
}
