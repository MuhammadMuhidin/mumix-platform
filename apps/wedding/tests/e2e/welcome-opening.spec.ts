import { expect, test } from '@playwright/test';

test('keenam demo membuka sambutan lalu ayat atau doa sebagai konten pertama', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const theme of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
    await page.goto('/demo/' + theme);
    await page.getByRole('button', { name: 'Buka Undangan' }).click();

    const intro = page.locator('.invitation-open-content > .invitation-section').first();
    await expect(intro).toHaveAttribute('id', 'salam');
    await expect(intro).toBeInViewport({ ratio: 0.1 });
    const headings = intro.locator('h2');
    await expect(headings).toHaveCount(2);
    await expect(headings.nth(0)).toHaveText('Selamat Datang');
    await expect(headings.nth(1)).toHaveText('Doa Pernikahan');
    await expect(intro.locator('.experience-verse-source')).toContainText('QS. Ar-Rum (30): 21');
    await expect(page.locator('#doa')).toHaveCount(0);
    await expect(page.locator('.experience-nav a[href="#salam"]')).toHaveCount(1);
    await expect(page.locator('.experience-nav a[href="#doa"]')).toHaveCount(0);
  }
});

for (const theme of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura', 'postmark']) {
  for (const viewport of [{ width: 390, height: 844 }, { width: 980, height: 1600 }]) {
    test(`${theme}: first section remains stable during scroll at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const response = await page.goto('/demo/' + theme);
      test.skip(theme === 'postmark' && response?.status() === 404, 'Postmark is inactive in the disposable catalog');
      expect(response?.ok()).toBe(true);
      const hero = page.locator('.invitation-hero');
      await page.getByRole('button', { name: 'Buka Undangan' }).click();
      const first = page.locator('.invitation-open-content > .invitation-section').first();
      await expect(first).toBeInViewport({ ratio: 0.1 });
      // Some themes transform the entire opened content during its entrance.
      // Sample the scroll baseline after that entrance has finished.
      await page.locator('.invitation-open-content').evaluate(async content => {
        await Promise.allSettled(content.getAnimations().map(animation => animation.finished));
      });

      // Verify the opened hero uses the large viewport as its stable minimum.
      // Browser emulation cannot reproduce a physical address bar collapsing.
      const stableHeight = await page.evaluate(() => {
        const probe = document.createElement('div');
        Object.assign(probe.style, { position: 'fixed', visibility: 'hidden', height: '100lvh', pointerEvents: 'none' });
        document.body.append(probe);
        const height = probe.getBoundingClientRect().height;
        probe.remove();
        return height;
      });
      await expect(hero).toHaveCSS('min-height', stableHeight + 'px');
      const position = () => first.evaluate(node => {
        const hero = node.closest('.experience-motion-root')?.querySelector('.invitation-hero');
        return {
          sectionTop: Math.round(node.getBoundingClientRect().top + window.scrollY),
          coverBottom: Math.round((hero?.getBoundingClientRect().bottom ?? 0) + window.scrollY),
        };
      });
      const before = await position();
      const hasStablePosition = async () => {
        const after = await position();
        return Math.abs(after.sectionTop - before.sectionTop) <= 2 && Math.abs(after.coverBottom - before.coverBottom) <= 2;
      };
      expect(before.sectionTop).toBeGreaterThanOrEqual(before.coverBottom - 1);
      await page.evaluate(() => window.scrollTo({ top: window.scrollY + 220, behavior: 'instant' }));
      await expect.poll(hasStablePosition).toBe(true);
      await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), Math.max(0, before.sectionTop - 100));
      await expect.poll(hasStablePosition).toBe(true);
    });
  }
}
