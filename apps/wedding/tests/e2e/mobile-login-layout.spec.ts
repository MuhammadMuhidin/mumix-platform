import { expect, test } from '@playwright/test';

for (const route of ['/login', '/admin/login', '/dashboard/login']) {
  for (const viewport of [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
    test(`${route} fits mobile viewport ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(route);
      await expect(page).toHaveURL(/\/login(?:\?area=admin)?$/);
      await expect(page.getByRole('heading',{name:'Masuk ke akun'})).toBeVisible();
      await expect(page.getByRole('link',{name:/Masuk admin|Masuk pelanggan/i})).toHaveCount(0);
      const submit = page.getByRole('button', { name: 'Masuk', exact: true });
      const dock = page.getByRole('navigation', { name: 'Navigasi bawah' });
      await expect(dock).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(submit).toBeInViewport({ ratio: 1 });
      const buttonBounds = await submit.boundingBox();
      const dockBounds = await dock.boundingBox();
      expect(buttonBounds).not.toBeNull();
      expect(dockBounds).not.toBeNull();
      if (buttonBounds && dockBounds) expect(buttonBounds.y + buttonBounds.height).toBeLessThanOrEqual(dockBounds.y);

      // A short viewport must still allow access to fields and submit.
      await page.setViewportSize({ width: viewport.width, height: 360 });
      await page.getByLabel('Kata sandi', { exact: true }).focus();
      await expect(page.getByLabel('Kata sandi', { exact: true })).toBeFocused();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(submit).toBeInViewport({ ratio: 1 });
      await expect.poll(() => page.evaluate(() => {
        const button = document.querySelector('main button[type="submit"]');
        const dock = document.querySelector('.mumix-bottom-nav');
        return !!button && !!dock && button.getBoundingClientRect().bottom <= dock.getBoundingClientRect().top + 1;
      })).toBe(true);
    });
  }
}
