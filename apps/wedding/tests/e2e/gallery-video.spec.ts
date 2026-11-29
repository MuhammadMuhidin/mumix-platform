import { expect, test } from '@playwright/test';

test('gallery videos span a full row in all six themes on mobile and desktop', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });

    for (const theme of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
      await page.goto('/demo/' + theme);
      await page.getByRole('button', { name: 'Buka Undangan' }).click();
      const gallery = page.locator('.experience-gallery');
      await expect(gallery).toBeVisible();

      const video = gallery.locator('video');
      await expect(video).toHaveCount(1);
      await expect(gallery.locator('img')).toHaveCount(6);
      await expect(video).toHaveAttribute('src', '/storefront/demo-wedding.mp4?v=1');
      await expect(video).toHaveJSProperty('muted', true);
      await video.scrollIntoViewIfNeeded();
      await expect.poll(() => video.evaluate(node => {
        const clip = node as HTMLVideoElement;
        return clip.readyState >= 1 && clip.videoWidth === 1920 && clip.videoHeight === 1080
          && clip.duration >= 14.9 && clip.duration <= 15.1;
      })).toBe(true);

      const measure = () => gallery.evaluate(element => {
        const figure = element.querySelector<HTMLElement>('.experience-gallery-video');
        const video = figure?.querySelector('video');
        const photos = [...element.querySelectorAll('figure:not(.experience-gallery-video)')];
        if (!figure || !video || photos.length === 0) throw new Error('Expected a video card and a photo card');
        // Some themes feature the first photo across the full gallery row.
        const smallestPhotoWidth = Math.min(...photos.map(photo => photo.getBoundingClientRect().width));
        return {
          galleryWidth: element.getBoundingClientRect().width,
          videoCardWidth: figure.getBoundingClientRect().width,
          photoCardWidth: smallestPhotoWidth,
          videoWidth: video.getBoundingClientRect().width,
          objectFit: getComputedStyle(video).objectFit,
          aspectRatio: getComputedStyle(video).aspectRatio,
          gridColumnEnd: getComputedStyle(figure).gridColumnEnd,
        };
      });

      for (const location of ['first', 'last']) {
        await gallery.evaluate((element, position) => {
          const figure = element.querySelector('.experience-gallery-video');
          if (figure) {
            if (position === 'first') element.prepend(figure);
            else element.append(figure);
          }
        }, location);

        const box = await measure();
        expect(box.gridColumnEnd).toBe('-1');
        expect(box.videoCardWidth).toBeGreaterThan(box.galleryWidth * 0.72);
        expect(box.videoWidth).toBeGreaterThan(box.photoCardWidth);
        expect(box.objectFit).toBe('contain');
        expect(box.aspectRatio).toBe('auto');
      }
    }
  }
});
