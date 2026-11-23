import { expect, test } from '@playwright/test';

const pages = [
  { url: '/', scenes: ['hero', 'featured', 'proof', 'steps', 'faq', 'final'] },
  { url: '/collections', scenes: ['collections'] },
  { url: '/dashboard/login', scenes: ['customer'] },
  { url: '/admin/login', scenes: ['admin'] },
] as const;

test('floral motifs appear throughout storefront without blocking controls or causing overflow', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });

    for (const entry of pages) {
      await page.goto(entry.url);

      for (const name of entry.scenes) {
        const scene = page.locator(`.mumix-floral-scene--${name}`);
        await expect(scene).toHaveCount(1);
        await expect(scene).toHaveAttribute('aria-hidden', 'true');
        await expect(scene).toHaveCSS('pointer-events', 'none');

        const motifs = scene.locator('.mumix-floral-motif');
        expect(await motifs.count()).toBeGreaterThanOrEqual(5);
        for (let i = 0; i < 5; i++) {
          await expect(motifs.nth(i)).toBeVisible();
          await expect(motifs.nth(i)).toHaveCSS('pointer-events', 'none');
          const image = await motifs.nth(i).evaluate(node => getComputedStyle(node).backgroundImage);
          expect(image).toContain('/storefront/ornaments/');
          expect(image).toContain('.svg');
        }
      }

      expect(await page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }
  }

  await page.goto('/dashboard/login');
  await page.getByLabel('Email', { exact: true }).click();
  await expect(page.getByLabel('Email', { exact: true })).toBeFocused();

  await page.goto('/collections');
  await page.getByRole('link', { name: 'Lihat demo Botanical' }).click();
  await expect(page).toHaveURL(new RegExp('/demo/botanical
});

test('prefers-reduced-motion keeps illustrations static and visible', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const motif = page.locator('.mumix-floral-scene--hero .mumix-floral-motif').first();
  await expect(motif).toBeVisible();
  await expect(motif).toHaveCSS('animation-name', 'none');
});
));
});

test('prefers-reduced-motion keeps illustrations static and visible', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const motif = page.locator('.mumix-floral-scene--hero .mumix-floral-motif').first();
  await expect(motif).toBeVisible();
  await expect(motif).toHaveCSS('animation-name', 'none');
});
