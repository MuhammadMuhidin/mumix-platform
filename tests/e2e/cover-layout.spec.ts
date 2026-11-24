import { expect, test } from '@playwright/test';

const themes = ['botanical', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura'] as const;
for (const theme of themes) {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    test(`${theme}: photo visible and closed cover fills ${viewport.width}px viewport`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/demo/' + theme);
      const hero = page.locator('.invitation-hero');
      const photo = hero.locator('.invitation-hero-demo-photo');
      const copy = hero.locator('.invitation-hero-copy');
      await expect(photo).toHaveCSS('opacity', '1');
      await expect(copy).toHaveCSS('background-image', 'none');
      await expect(copy).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(page.locator('.invitation-open-content')).toBeHidden();
      const geometry = await hero.evaluate(node => {
        const heroRect = node.getBoundingClientRect();
        const mainRect = node.closest('main')?.getBoundingClientRect();
        return { bottom: heroRect.bottom, mainBottom: mainRect?.bottom ?? 0, viewport: window.innerHeight };
      });
      expect(geometry.bottom).toBeGreaterThanOrEqual(geometry.viewport - 1);
      expect(geometry.mainBottom - geometry.bottom).toBeLessThanOrEqual(1);
      await expect(page.getByRole('button', { name: 'Buka Undangan' })).toBeVisible();
      await page.getByRole('button', { name: 'Buka Undangan' }).click();
      await expect(page.locator('.invitation-open-content')).toBeVisible();
    });
  }
}
