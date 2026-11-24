import { expect, test } from '@playwright/test';

const themes = ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura'] as const;
const viewports = [
  { width: 320, height: 568 }, { width: 390, height: 844 },
  { width: 430, height: 932 }, { width: 768, height: 1024 },
  { width: 769, height: 1024 }, { width: 980, height: 1600 },
  { width: 1024, height: 768 }, { width: 1280, height: 800 }, { width: 1920, height: 1080 },
];

for (const theme of themes) {
  for (const viewport of viewports) {
    test(`${theme}: responsive invitation at ${viewport.width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/demo/' + theme);
      const hero = page.locator('.invitation-hero');
      const open = page.getByRole('button', { name: 'Buka Undangan' });
      await expect(open).toBeVisible();
      await expect(page.locator('.invitation-open-content')).toBeHidden();
      await expect.poll(() => hero.evaluate(node => {
        const rect = node.getBoundingClientRect();
        const main = node.closest('main')?.getBoundingClientRect();
        return rect.bottom >= window.innerHeight - 1 && !!main && main.bottom - rect.bottom <= 1;
      })).toBe(true);
      if (process.env.E2E_RESPONSIVE_SCREENSHOTS === '1') {
        await testInfo.attach('cover', { body: await page.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
      }
      const photo = page.locator('.invitation-desktop-photo');
      const panel = page.locator('.invitation-column');
      const desktop = viewport.width > 768;
      if (desktop) {
        await expect(photo).toBeVisible();
        const cover = await hero.locator('img.invitation-hero-demo-photo').getAttribute('src');
        await expect(photo.locator('img')).toHaveAttribute('src', cover ?? '');
        await expect.poll(() => photo.locator('img').evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
        const left = await photo.boundingBox();
        const right = await panel.boundingBox();
        expect(left).not.toBeNull();
        expect(right).not.toBeNull();
        if (left && right) {
          expect(left.x).toBeCloseTo(0, 0);
          expect(left.x + left.width).toBeCloseTo(right.x, 0);
          expect(right.width).toBeCloseTo(430, 0);
          expect(left.height).toBeCloseTo(right.height, 0);
        }
      } else {
        await expect(photo).toBeHidden();
      }
      await open.click();
      await expect(page.locator('.invitation-open-content')).toBeVisible();
      const columns = 2;
      const gallery = page.locator('.experience-gallery');
      await expect(gallery).toBeVisible();
      if (theme === 'ivory-studio') {
        await expect(page.locator('#galeri')).toHaveCSS('display', 'block');
      }
      await expect.poll(() => gallery.evaluate(node => getComputedStyle(node).gridTemplateColumns.trim().split(/\s+/).length)).toBe(columns);
      await expect.poll(() => page.locator('.experience-couple').evaluate(node => getComputedStyle(node).gridTemplateColumns.trim().split(/\s+/).length)).toBe(1);
      await expect.poll(() => page.locator('.experience-events').evaluate(node => getComputedStyle(node).gridTemplateColumns.trim().split(/\s+/).length)).toBe(1);
      await expect(gallery.locator('.experience-gallery-video')).toHaveCSS('grid-column-end', '-1');
      await expect(page.locator('.experience-footer > h2')).toHaveCSS('text-align', 'center');
      await expect(page.locator('.experience-nav')).toHaveCSS('position', 'fixed');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      const fits = await gallery.evaluate(node => {
        const bounds = node.getBoundingClientRect();
        return [...node.querySelectorAll('figure')].every(figure => {
          const box = figure.getBoundingClientRect();
          // Desktop polaroid rotations intentionally extend slightly past their tracks.
          return box.width > 0 && box.left >= bounds.left - 24 && box.right <= bounds.right + 24;
        });
      });
      expect(fits).toBe(true);
      if (desktop) {
        await gallery.scrollIntoViewIfNeeded();
        await expect(photo).toHaveCSS('position', 'fixed');
        const fillsViewport = () => photo.evaluate(node => {
          const bounds = node.getBoundingClientRect();
          const column = document.querySelector('.invitation-column')?.getBoundingClientRect();
          return Math.abs(bounds.top) <= 1 &&
            Math.abs(bounds.bottom - window.innerHeight) <= 1 &&
            !!column && Math.abs(bounds.right - column.left) <= 1;
        });
        await expect.poll(fillsViewport).toBe(true);
        // The photo must remain pinned at the end as well as mid-scroll.
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await expect.poll(fillsViewport).toBe(true);
        // Simulate additional visible height when browser chrome collapses.
        await page.setViewportSize({ width: viewport.width, height: viewport.height + 140 });
        await expect.poll(fillsViewport).toBe(true);
        await page.setViewportSize(viewport);
        await expect.poll(fillsViewport).toBe(true);
        await gallery.scrollIntoViewIfNeeded();
        const dock = await page.locator('.experience-nav').boundingBox();
        const column = await panel.boundingBox();
        expect(dock).not.toBeNull();
        expect(column).not.toBeNull();
        if (dock && column) {
          expect(dock.x).toBeGreaterThanOrEqual(column.x - 1);
          expect(dock.x + dock.width).toBeLessThanOrEqual(column.x + column.width + 1);
        }
      }
      if (process.env.E2E_RESPONSIVE_SCREENSHOTS === '1') {
        await gallery.scrollIntoViewIfNeeded();
        await testInfo.attach('gallery', { body: await page.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
      }
    });
  }
}
