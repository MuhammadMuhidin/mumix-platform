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
      const geometry = () => hero.evaluate(node => {
        const heroRect = node.getBoundingClientRect();
        const mainRect = node.closest('main')?.getBoundingClientRect();
        return { bottom: heroRect.bottom, mainBottom: mainRect?.bottom ?? 0, viewport: window.innerHeight };
      });
      await expect.poll(async () => {
        const { bottom, mainBottom, viewport } = await geometry();
        return bottom >= viewport - 1 && mainBottom - bottom <= 1;
      }).toBe(true);
      await expect(page.getByRole('button', { name: 'Buka Undangan' })).toBeVisible();
      await page.getByRole('button', { name: 'Buka Undangan' }).click();
      await expect(page.locator('.invitation-open-content')).toBeVisible();
    });
  }
}

const allThemes = [...themes, 'nocturne', 'postmark'] as const;
for (const theme of allThemes) {
  for (const viewport of [{ width: 390, height: 844 }, { width: 980, height: 1600 }, { width: 1440, height: 900 }]) {
    test(`${theme}: cover crop stays stable on opening and scrolling at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const response = await page.goto('/demo/' + theme);
      test.skip(theme === 'postmark' && response?.status() === 404, 'Postmark is inactive in the disposable catalog');
      expect(response?.ok()).toBe(true);
      const desktop = viewport.width > 768;
      const frame = page.locator(desktop ? '.invitation-desktop-photo' : '.invitation-hero');
      const photo = frame.locator(desktop ? 'img' : '.invitation-hero-demo-photo');
      await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      await expect(photo).toHaveCSS('animation-name', 'none');
      await expect(photo).toHaveCSS('transform', 'none');
      const crop = () => photo.evaluate(img => {
        const rect = img.getBoundingClientRect();
        const parent = img.parentElement?.getBoundingClientRect();
        return { width: rect.width, height: rect.height, left: rect.left - (parent?.left ?? 0), top: rect.top - (parent?.top ?? 0) };
      });
      const before = await crop();
      const hasStableCrop = async () => {
        const after = await crop();
        return Object.keys(before).every(key => Math.abs(after[key as keyof typeof after] - before[key as keyof typeof before]) <= 2);
      };
      expect(before.height).toBeGreaterThanOrEqual(viewport.height - 1);
      await page.getByRole('button', { name: 'Buka Undangan' }).click();
      await expect(page.locator('.invitation-open-content')).toBeVisible();
      await expect.poll(hasStableCrop).toBe(true);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect.poll(hasStableCrop).toBe(true);
      if (desktop) await expect(frame).toHaveCSS('position', 'fixed');

      // Desktop Playwright does not collapse mobile browser chrome. Shrink just
      // the clipping frame while keeping the large viewport constant, then
      // restore it, to exercise the same relationship without resizing lvh.
      await frame.evaluate(node => {
        node.style.setProperty('height', 'calc(100lvh - 120px)');
        node.style.setProperty('min-height', '0');
        node.style.setProperty('flex', 'none');
      });
      try {
        await expect.poll(async () => (await frame.boundingBox())?.height ?? 0).toBeLessThanOrEqual(viewport.height - 119);
        await expect.poll(hasStableCrop).toBe(true);
        await expect(photo).toHaveCSS('object-fit', 'cover');
        await expect(frame).toHaveCSS('overflow', 'hidden');
      } finally {
        await frame.evaluate(node => {
          node.style.removeProperty('height');
          node.style.removeProperty('min-height');
          node.style.removeProperty('flex');
        });
      }
      await expect.poll(hasStableCrop).toBe(true);
    });
  }
}
