import { expect, test } from '@playwright/test';

const themes = ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura'] as const;
const viewports = [
  { width: 320, height: 568 }, { width: 390, height: 844 },
  { width: 430, height: 932 }, { width: 768, height: 1024 },
  { width: 1280, height: 800 }, { width: 1920, height: 1080 },
];

for (const theme of themes) {
  for (const viewport of viewports) {
    test(`${theme}: responsive invitation at ${viewport.width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/demo/' + theme);
      const hero = page.locator('.invitation-hero');
      const open = page.getByRole('button', { name: 'Buka Undangan' });
      await expect(open).toBeVisible();
      await expect(page.locator('.invitation-open-content')).toBeHidden();
      await expect.poll(() => hero.evaluate(node => {
        const rect = node.getBoundingClientRect();
        const main = node.closest('main')?.getBoundingClientRect();
        return rect.bottom >= window.innerHeight - 1 && !!main && main.bottom - rect.bottom <= 1;
      })).toBe(true);
      if (process.env.E2E_RESPONSIVE_SCREENSHOTS === '1') {
        await testInfo.attach('cover', { body: await page.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
      }
      await open.click();
      await expect(page.locator('.invitation-open-content')).toBeVisible();
      const compact = viewport.width <= 768;
      const columns = compact ? 2 : theme === 'ivory-studio' ? 6 : theme === 'nocturne' ? 2 : 3;
      const gallery = page.locator('.experience-gallery');
      await expect(gallery).toBeVisible();
      await expect.poll(() => gallery.evaluate(node => getComputedStyle(node).gridTemplateColumns.trim().split(/\s+/).length)).toBe(columns);
      await expect.poll(() => page.locator('.experience-couple').evaluate(node => getComputedStyle(node).gridTemplateColumns.trim().split(/\s+/).length)).toBe(compact ? 1 : 2);
      if (compact) {
        await expect.poll(() => page.locator('.experience-events').evaluate(node => getComputedStyle(node).gridTemplateColumns.trim().split(/\s+/).length)).toBe(1);
      }
      await expect(gallery.locator('.experience-gallery-video')).toHaveCSS('grid-column-end', '-1');
      await expect(page.locator('.experience-footer > h2')).toHaveCSS('text-align', 'center');
      await expect(page.locator('.experience-nav')).toHaveCSS('position', 'fixed');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      const fits = await gallery.evaluate(node => {
        const bounds = node.getBoundingClientRect();
        return [...node.querySelectorAll('figure')].every(figure => {
          const box = figure.getBoundingClientRect();
          // Desktop polaroid rotations intentionally extend slightly past their tracks.
          return box.width > 0 && box.left >= bounds.left - 24 && box.right <= bounds.right + 24;
        });
      });
      expect(fits).toBe(true);
      if (process.env.E2E_RESPONSIVE_SCREENSHOTS === '1') {
        await gallery.scrollIntoViewIfNeeded();
        await testInfo.attach('gallery', { body: await page.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
      }
    });
  }
}
