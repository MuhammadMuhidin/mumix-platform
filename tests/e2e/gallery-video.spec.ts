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

      // Demo data contains photos, so insert a video card to exercise the same
      // markup/class that Gallery renders for customer-uploaded videos.
      await gallery.evaluate(element => {
        const figure = document.createElement('figure');
        figure.className = 'experience-gallery-video';
        const video = document.createElement('video');
        video.controls = true;
        video.playsInline = true;
        figure.appendChild(video);
        element.prepend(figure);
      });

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
        if (location === 'last') {
          await gallery.evaluate(element => {
            const figure = element.querySelector('.experience-gallery-video');
            if (figure) element.append(figure);
          });
        }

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
