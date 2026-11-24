import { expect, test } from '@playwright/test';

const themes = ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura'] as const;

test('Collections phone thumbnails match each DEMO theme cover', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/collections');
  for (const theme of themes) {
    const art = page.locator('.mumix-art--' + theme);
    await expect(art).toBeVisible();
    const background = await art.evaluate(element =>
      getComputedStyle(element).getPropertyValue('--art-image'));
    expect(background).toContain('demo-id-2026-' + theme + '-cover.webp');
  }
});

for (const theme of themes) {
  test(theme + ': distinct cover, bride, groom and six gallery photos', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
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
    await expect(gallery).toHaveCount(6);
    await expect(gallery.first()).toHaveAttribute('src',
      new RegExp('demo-id-2026-' + theme + '-gallery\\.webp'));

    for (let index = 1; index < 6; index++) {
      const role = 'gallery-' + String(index + 1).padStart(2, '0');
      await expect(gallery.nth(index)).toHaveAttribute('src',
        new RegExp('demo-id-2026-' + theme + '-' + role + '\\.webp'));
    }

    const coverUrl = '/storefront/demo-id-2026-' + theme + '-cover.webp';
    const coverDimensions = await page.evaluate(async (url) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return { long: Math.max(image.naturalWidth, image.naturalHeight), short: Math.min(image.naturalWidth, image.naturalHeight) };
    }, coverUrl);
    expect(coverDimensions.long, theme + ' cover long edge').toBeGreaterThanOrEqual(1536);
    expect(coverDimensions.short, theme + ' cover short edge').toBeGreaterThanOrEqual(900);
    const urls = [coverUrl];
    for (const image of [coupleImages.nth(0), coupleImages.nth(1), ...await gallery.all()]) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(async () => image.evaluate(node => {
        const photo = node as HTMLImageElement;
        return Math.max(photo.naturalWidth, photo.naturalHeight) >= 1536 && Math.min(photo.naturalWidth, photo.naturalHeight) >= 900;
      })).toBe(true);
      urls.push(await image.getAttribute('src') ?? '');
    }
    expect(new Set(urls).size).toBe(9);
  });
}
