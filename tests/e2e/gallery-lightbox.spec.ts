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
      const panel = dialog.locator('.gallery-lightbox-panel');
      const stage = dialog.locator('.gallery-lightbox-stage');
      await expect(image).toHaveCSS('object-fit', 'contain');
      const initial = await stage.boundingBox();
      if (!initial) throw new Error('Gallery stage has no bounding box');
      const panelInitial = await panel.boundingBox();
      if (!panelInitial) throw new Error('Gallery panel has no bounding box');
      // Navigate every photo, including mixed portrait and landscape dimensions.
      for (let index = 0; index < await photos.count(); index++) {
        await dialog.locator('.gallery-lightbox-thumbnails button').nth(index).click();
        await expect.poll(() => image.evaluate(node => {
          const photo = node as HTMLImageElement;
          return photo.complete && photo.naturalWidth > 0;
        })).toBe(true);
        const bounds = await image.boundingBox();
        const current = await stage.boundingBox();
        const panelCurrent = await panel.boundingBox();
        if (!bounds || !current || !panelCurrent) throw new Error('Gallery geometry unavailable');
        expect(Math.abs(current.width - initial.width)).toBeLessThan(2);
        expect(Math.abs(current.height - initial.height)).toBeLessThan(2);
        expect(Math.abs(panelCurrent.height - panelInitial.height)).toBeLessThan(2);
        expect(Math.abs(bounds.width - current.width)).toBeLessThan(2);
        expect(Math.abs(bounds.height - current.height)).toBeLessThan(2);
        expect(current.x).toBeGreaterThanOrEqual(0);
        expect(current.y).toBeGreaterThanOrEqual(0);
        expect(current.x + current.width).toBeLessThanOrEqual(width + 1);
        expect(current.y + current.height).toBeLessThanOrEqual(845);
      }
      await dialog.locator('.gallery-lightbox-thumbnails button').first().click();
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
