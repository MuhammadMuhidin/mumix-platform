import { expect, test } from '@playwright/test';

for (const width of [390, 1280]) {
  test('gallery photo viewer works in all six themes at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });

    for (const theme of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
      await page.goto('/demo/' + theme);
      await page.getByRole('button', { name: 'Buka Undangan' }).click();
      const photos = page.locator('.gallery-photo-trigger');
      await expect(photos.first()).toBeVisible();
      await expect(photos.locator('svg, .gallery-photo-expand')).toHaveCount(0);
      const firstSrc = await photos.first().locator('img').getAttribute('src');
      await photos.first().click();
      const dialog = page.locator('dialog.gallery-lightbox');
      await expect(dialog).toBeVisible();
      const image = dialog.locator('.gallery-lightbox-image');
      await expect(image).toHaveAttribute('src', firstSrc ?? '');
      if (await photos.count() > 1) {
        const nextSrc = await photos.nth(1).locator('img').getAttribute('src');
        await dialog.locator('.gallery-lightbox-arrow').last().click();
        await expect(image).toHaveAttribute('src', nextSrc ?? '');
        await page.keyboard.press('ArrowLeft');
        await expect(image).toHaveAttribute('src', firstSrc ?? '');
      }
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
      await expect(photos.first()).toBeFocused();
      await photos.first().click();
      await dialog.getByRole('button', { name: 'Tutup galeri' }).click();
      await expect(dialog).not.toBeVisible();
    }
  });
}
