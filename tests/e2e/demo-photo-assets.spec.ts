import { expect, test } from '@playwright/test';

const themes = ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura'] as const;

test('DEMO and Collections use each theme’s distinct Indonesian wedding photo set', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/collections');

  for (const theme of themes) {
    const collectionArt = page.locator('.mumix-art--' + theme);
    await expect(collectionArt).toBeVisible();
    const background = await collectionArt.evaluate(element =>
      getComputedStyle(element).getPropertyValue('--art-image'));
    expect(background).toContain('demo-id-2026-' + theme + '-cover.webp');

    await page.goto('/demo/' + theme);
    const cover = page.locator('.invitation-hero-demo-photo');
    await expect(cover).toBeVisible();
    await expect(cover).toHaveCSS('background-image',
      new RegExp('demo-id-2026-' + theme + '-cover\\.webp'));

    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    await expect(page.locator('.invitation-open-content')).toBeVisible();

    const coupleImages = page.locator('.experience-couple img');
    await expect(coupleImages).toHaveCount(2);
    await expect(coupleImages.nth(0)).toHaveAttribute('src',
      new RegExp('demo-id-2026-' + theme + '-bride\\.webp'));
    await expect(coupleImages.nth(1)).toHaveAttribute('src',
      new RegExp('demo-id-2026-' + theme + '-groom\\.webp'));

    const gallery = page.locator('.experience-gallery img');
    await expect(gallery).toHaveCount(1);
    await expect(gallery.first()).toHaveAttribute('src',
      new RegExp('demo-id-2026-' + theme + '-gallery\\.webp'));

    const urls = [theme + '-cover'];
    for (const image of [coupleImages.nth(0), coupleImages.nth(1), gallery.first()]) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(async () => image.evaluate(node => (node as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
      urls.push(await image.getAttribute('src') ?? '');
    }
    expect(new Set(urls).size).toBe(4);
    await page.goto('/collections');
  }
});
