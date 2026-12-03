import { expect, test } from '@playwright/test';

const themes = ['minangkala', 'singgasana-minang'] as const;
const viewports = [
  { width: 320, height: 568 }, { width: 390, height: 844 },
  { width: 430, height: 932 }, { width: 768, height: 1024 },
  { width: 769, height: 1024 }, { width: 980, height: 1600 },
  { width: 1024, height: 768 }, { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
];

for (const theme of themes) {
  const asset = `/storefront/demo-id-2026-${theme}-cover.webp?v=minang-cover-1`;
  const required = process.env[theme === 'minangkala' ? 'E2E_MINANGKALA_VISUAL' : 'E2E_SINGGASANA_VISUAL'] === '1';

  for (const viewport of viewports) {
    test(`${theme}: full-bleed cover at ${viewport.width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const response = await page.goto(`/demo/${theme}`);
      test.skip(!required && response?.status() === 404, 'Enable the theme in the disposable fixture');
      expect(response?.ok()).toBe(true);

      const hero = page.locator(`.invitation.${theme} .invitation-hero`);
      const image = hero.locator('img.invitation-hero-demo-photo');
      await expect(image).toHaveAttribute('src', asset);
      await expect.poll(() => image.evaluate((photo: HTMLImageElement) => {
        const { naturalWidth, naturalHeight } = photo;
        return photo.complete && Math.min(naturalWidth, naturalHeight) >= 900
          && Math.max(naturalWidth, naturalHeight) >= 1536;
      })).toBe(true);
      await expect(image).toHaveCSS('object-fit', 'cover');
      await expect(hero.locator('.royal-object--crown')).toHaveCount(0);
      await expect.poll(() => image.evaluate(photo => {
        const frame = photo.parentElement?.getBoundingClientRect();
        const bounds = photo.getBoundingClientRect();
        return !!frame && Math.abs(bounds.top - frame.top) <= 1
          && Math.abs(bounds.left - frame.left) <= 1 && bounds.right >= frame.right - 1
          && bounds.bottom >= frame.bottom - 4 && frame.bottom >= window.innerHeight - 1
          && document.documentElement.scrollWidth <= window.innerWidth;
      })).toBe(true);

      const desktopPhoto = page.locator('.invitation-desktop-photo');
      const desktop = viewport.width > 768;
      if (desktop) {
        await expect(desktopPhoto).toBeVisible();
        await expect(desktopPhoto.locator('img')).toHaveAttribute('src', asset);
        await expect(desktopPhoto).toHaveCSS('position', 'fixed');
      } else {
        await expect(desktopPhoto).toBeHidden();
      }
      const open = hero.getByRole('button', { name: 'Buka Undangan' });
      await expect(open).toBeVisible();
      if (process.env.E2E_RESPONSIVE_SCREENSHOTS === '1') {
        const path = testInfo.outputPath('cover.png');
        await page.screenshot({ path, animations: 'disabled' });
        await testInfo.attach('cover', { path, contentType: 'image/png' });
      }
      await open.click();
      await expect(page.locator('.invitation-open-content')).toBeVisible();
      if (desktop) await expect(desktopPhoto).toHaveCSS('position', 'fixed');
    });
  }

  test(`${theme}: Collections uses the demo cover`, async ({ page }) => {
    await page.goto('/collections');
    const artwork = page.locator(`.mumix-art--${theme} .mumix-phone-screen`);
    test.skip(!required && !await artwork.count(), 'Enable the theme in the disposable fixture');
    const background = await artwork.evaluate(node => getComputedStyle(node).backgroundImage);
    expect(background).toContain(asset);
    const card = page.locator('.mumix-theme-card').filter({ has: artwork });
    await card.locator(`a[href="/demo/${theme}"]`).click();
    await expect(page.locator('img.invitation-hero-demo-photo')).toHaveAttribute('src', asset);
  });
}
