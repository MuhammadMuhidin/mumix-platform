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
      await expect(image).toHaveCSS('object-fit', 'scale-down');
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

// Exercise normal motion too: reduced-motion alone hides photo-filter regressions.
for (const width of [390, 1280]) {
  for (const theme of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
    test(theme + ': HD gallery without photo effects at ' + width + 'px', async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('/demo/' + theme);
      await page.getByRole('button', { name: 'Buka Undangan' }).click();
      const triggers = page.locator('.gallery-photo-trigger');
      await expect(triggers).toHaveCount(6);
      for (const [index, trigger] of (await triggers.all()).entries()) {
        await trigger.scrollIntoViewIfNeeded();
        const photo = trigger.locator('img');
        const figure = trigger.locator('..');
        await expect(photo).toHaveAttribute('src', /[?]v=hd-gallery-clarity-1$/);
        await expect.poll(() => photo.evaluate(node => {
          const img = node as HTMLImageElement;
          return img.complete && Math.max(img.naturalWidth, img.naturalHeight) >= 1536 && Math.min(img.naturalWidth, img.naturalHeight) >= 900;
        })).toBe(true);
        for (const surface of [figure, trigger, photo]) {
          await expect(surface).toHaveCSS('filter', 'none');
          await expect(surface).toHaveCSS('transform', 'none');
          await expect(surface).toHaveCSS('opacity', '1');
        }
        expect(await figure.evaluate(node => getComputedStyle(node, '::after').content)).toBe('none');
        const source = await photo.getAttribute('src');
        await trigger.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const before = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY, hash: location.hash }));
        expect(before.y).toBeGreaterThan(0);
        if (index === 0) {
          // Reproduce touch-browser behavior where a tap does not focus the button.
          await page.locator('.invitation-open-content').focus();
          await page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), before.y);
          await trigger.evaluate(node => (node as HTMLButtonElement).click());
        } else {
          await trigger.click();
        }
        const dialog = page.locator('dialog.gallery-lightbox');
        const image = dialog.locator('.gallery-lightbox-image');
        await expect(dialog).toBeVisible();
        await expect(image).toHaveAttribute('src', source ?? '');
        await expect(image).toHaveCSS('object-fit', 'scale-down');
        await expect(image).toHaveCSS('filter', 'none');
        await expect(image).toHaveCSS('transform', 'none');
        await expect.poll(() => image.evaluate(node => {
          const img = node as HTMLImageElement;
          return img.complete && Math.max(img.naturalWidth, img.naturalHeight) >= 1536 && Math.min(img.naturalWidth, img.naturalHeight) >= 900;
        })).toBe(true);
        // Changing photos must not replace the original scroll/focus snapshot.
        await dialog.locator('.gallery-lightbox-arrow').last().click();
        if (index % 3 === 0) {
          await dialog.getByRole('button', { name: 'Tutup galeri' }).click();
        } else if (index % 3 === 1) {
          await page.keyboard.press('Escape');
        } else {
          // Dialog covers the viewport; the corner is outside its padded panel.
          await dialog.click({ position: { x: 2, y: 2 } });
        }
        await expect(dialog).not.toBeVisible();
        await expect(trigger).toBeFocused();
        await expect.poll(() => page.evaluate(y => Math.abs(window.scrollY - y), before.y)).toBeLessThanOrEqual(2);
        expect(await page.evaluate(() => window.scrollX)).toBe(before.x);
        expect(await page.evaluate(() => location.hash)).toBe(before.hash);
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).not.toBe('hidden');
      }
    });
  }
}
