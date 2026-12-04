import { expect, test } from '@playwright/test';

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test('Postmark photo-first cover and postal art: ' + reducedMotion, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion });
    await page.goto('/demo/postmark');
    // Enable the theme in the disposable test database before running.
    test.skip(!(await page.locator('.invitation.postmark').count()), 'Postmark must be enabled in the E2E environment');
    const hero = page.locator('.invitation-hero');
    await expect(hero.locator('.invitation-hero-demo-photo')).toHaveCSS('opacity', '1');
    await expect(hero.locator('.invitation-hero-copy')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(hero.locator('.postmark-envelope, .postmark-postal-art')).toHaveCount(0);
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const art = page.locator('.invitation-open-content .postmark-postal-art');
    expect(await art.count()).toBeGreaterThan(3);
    const floating = art.first().locator('.postmark-postal-float');
    await expect(floating).toHaveCSS('animation-name', reducedMotion === 'reduce' ? 'none' : 'PostmarkPostalFloat');
    if (reducedMotion === 'no-preference') {
      await floating.scrollIntoViewIfNeeded();
      await expect.poll(() => floating.evaluate(el => el.getAnimations().some(a => a.playState === 'running'))).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
}

for (const viewport of [{ width: 980, height: 1600 }, { width: 1280, height: 800 }, { width: 1920, height: 1080 }]) {
  test('Postmark desktop retains upper portrait framing at ' + viewport.width + 'px', async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/demo/postmark');
    test.skip(!(await page.locator('.invitation.postmark').count()), 'Postmark must be enabled in the E2E environment');
    const panel = page.locator('.invitation-desktop-photo');
    const photo = panel.locator('img');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveCSS('position', 'fixed');
    await expect(photo).toHaveCSS('object-fit', 'cover');
    await expect(photo).toHaveCSS('object-position', '50% 0%');
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    const cover = await page.locator('.invitation-hero-demo-photo').getAttribute('src');
    expect(cover).toBeTruthy();
    await expect(photo).toHaveAttribute('src', cover!);
    await expect(page.locator('.invitation-column')).toHaveCSS('width', '430px');
    const assertFills = () => panel.evaluate(node => {
      const rect = node.getBoundingClientRect();
      const column = document.querySelector('.invitation-column')?.getBoundingClientRect();
      return !!column && Math.abs(rect.top) <= 1 && Math.abs(rect.bottom - window.innerHeight) <= 1 && Math.abs(rect.right - column.left) <= 1;
    });
    await expect.poll(assertFills).toBe(true);
    if (process.env.E2E_RESPONSIVE_SCREENSHOTS === '1') {
      await testInfo.attach('postmark-desktop-cover', { body: await page.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
    }
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    await page.locator('.experience-footer').scrollIntoViewIfNeeded();
    await expect.poll(assertFills).toBe(true);
    await expect(photo).toHaveCSS('object-position', '50% 0%');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(panel).toBeHidden();
    await expect(page.locator('.invitation-hero-demo-photo')).toHaveCSS('object-position', '50% 32%');
  });
}

for (const width of [320, 390, 1280]) {
  test('Postmark taped couple portraits at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/demo/postmark');
    test.skip(!(await page.locator('.invitation.postmark').count()), 'Postmark must be enabled in the E2E environment');
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const cards = page.locator('.invitation.postmark #mempelai .experience-couple article');
    await expect(cards).toHaveCount(2);
    for (const index of [0, 1]) {
      const card = cards.nth(index);
      const photo = card.locator(':scope > img');
      await photo.scrollIntoViewIfNeeded();
      await expect(photo).toBeVisible();
      await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      const result = await card.evaluate(el => {
        const img = el.querySelector('img')!;
        const matrix = new DOMMatrixReadOnly(getComputedStyle(img).transform);
        const tape = getComputedStyle(el, '::before');
        const frame = img.getBoundingClientRect();
        const cardRect = el.getBoundingClientRect();
        return {
          angle: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI,
          tapeContent: tape.content,
          tapePosition: tape.position,
          tapePointerEvents: tape.pointerEvents,
          fits: frame.left >= cardRect.left - 1 && frame.right <= cardRect.right + 1,
          nameTransform: getComputedStyle(el.querySelector('h3')!).transform,
        };
      });
      expect(result.angle).toBeCloseTo(index === 0 ? -2 : 2, 1);
      expect(result.tapeContent).toBe('""');
      expect(result.tapePosition).toBe('absolute');
      expect(result.tapePointerEvents).toBe('none');
      expect(result.fits).toBe(true);
      expect(result.nameTransform).toBe('none');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
