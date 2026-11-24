import { expect, test } from '@playwright/test';

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test('Postmark photo-first cover and postal art: ' + reducedMotion, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion });
    await page.goto('/demo/postmark');
    // Enable the theme in the disposable test database before running.
    test.skip(!(await page.locator('.invitation.postmark').count()), 'Postmark must be enabled in the E2E environment');
    const hero = page.locator('.invitation-hero');
    await expect(hero.locator('.invitation-hero-demo-photo')).toHaveCSS('opacity', '1');
    await expect(hero.locator('.invitation-hero-copy')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(hero.locator('.postmark-envelope, .postmark-postal-art')).toHaveCount(0);
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const art = page.locator('.invitation-open-content .postmark-postal-art');
    expect(await art.count()).toBeGreaterThan(3);
    const floating = art.first().locator('.postmark-postal-float');
    await expect(floating).toHaveCSS('animation-name', reducedMotion === 'reduce' ? 'none' : 'PostmarkPostalFloat');
    if (reducedMotion === 'no-preference') {
      await floating.scrollIntoViewIfNeeded();
      await expect.poll(() => floating.evaluate(el => el.getAnimations().some(a => a.playState === 'running'))).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
}
