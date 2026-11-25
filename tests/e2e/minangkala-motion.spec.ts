import { expect, test } from '@playwright/test';

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test('Minangkala individual reveal ' + viewport.width + ' ' + reducedMotion, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion });
      await page.goto('/demo/minangkala');
      test.skip(!(await page.locator('.invitation.minangkala').count()), 'Enable Minangkala in disposable test DB only');
      await expect(page.locator('.invitation-hero-demo-photo')).toHaveCSS('opacity', '1');
      if (reducedMotion === 'no-preference') {
        await expect(page.locator('.minangkala-name').first()).toHaveAttribute('data-minangkala-shown', 'true');
      }
      await page.getByRole('button', { name: 'Buka Undangan' }).click();
      const sections = page.locator('.invitation-open-content .invitation-section');
      expect(await sections.count()).toBeGreaterThan(3);
      for (const section of await sections.all()) {
        await expect(section.locator('.theme-atmosphere--section .theme-atmosphere-item')).toHaveCount(16);
        const heading = section.locator('h2,h3').first();
        if (await heading.count()) {
          await heading.scrollIntoViewIfNeeded();
          if (reducedMotion === 'no-preference') await expect(heading).toHaveAttribute('data-minangkala-shown', 'true');
          else await expect(heading).toHaveCSS('opacity', '1');
        }
        if (process.env.E2E_RESPONSIVE_SCREENSHOTS === '1') {
          await testInfo.attach('scene-' + (await section.getAttribute('id') ?? 'footer'), { body: await page.screenshot(), contentType: 'image/png' });
        }
      }
      if (reducedMotion === 'no-preference') {
        expect(await page.locator('[data-minangkala-reveal]').count()).toBeGreaterThan(30);
        const footer = page.locator('.experience-footer');
        await footer.scrollIntoViewIfNeeded();
        await expect(footer).toHaveAttribute('data-minangkala-active', 'true');
        await expect(page.locator('.invitation-hero')).toHaveAttribute('data-minangkala-active', 'false');
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      if (viewport.width > 768) await expect(page.locator('.invitation-desktop-photo')).toHaveCSS('position', 'fixed');
    });
  }
}
