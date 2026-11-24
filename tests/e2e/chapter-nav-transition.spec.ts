import { expect, test } from '@playwright/test';

for (const width of [390, 1280]) {
  for (const theme of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
    test(theme + ': active dock transitions without jumping at ' + width + 'px', async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('/demo/' + theme);
      await page.getByRole('button', { name: 'Buka Undangan' }).click();
      const dock = page.locator('.experience-nav');
      const first = dock.locator('a[href="#salam"]');
      const gallery = dock.locator('a[href="#galeri"]');
      await first.click();
      await expect(first).toHaveAttribute('aria-current', 'location');
      await expect(first.locator('.experience-nav-label')).toHaveCSS('opacity', '1');
      await gallery.click();
      await expect(gallery).toHaveAttribute('aria-current', 'location');
      await expect(dock.locator('[aria-current="location"]')).toHaveCount(1);
      await expect(gallery).toHaveCSS('flex-basis', 'auto');
      await expect(first).toHaveCSS('flex-basis', 'auto');
      await expect(gallery.locator('.experience-nav-label')).toHaveCSS('opacity', '1');
      await expect(first.locator('.experience-nav-label')).toHaveCSS('max-width', '0px');
      // Selection must also follow a manually scrolled section without a click.
      await page.locator('#mempelai').evaluate(node => node.scrollIntoView({ block: 'start', behavior: 'instant' }));
      const couple = dock.locator('a[href="#mempelai"]');
      await expect(couple).toHaveAttribute('aria-current', 'location');
      await expect(couple.locator('.experience-nav-label')).toHaveCSS('opacity', '1');
      await expect(dock.locator('[aria-current="location"]')).toHaveCount(1);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(couple.locator('.experience-nav-label')).toHaveCSS('transition-delay', '0s');
    });
  }
}
