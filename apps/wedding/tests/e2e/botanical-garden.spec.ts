import { expect, test } from '@playwright/test';

for (const width of [320, 390, 430, 1280]) {
  test('Botanical enchanted garden layout at ' + width + 'px', async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/demo/botanical');
    const theme = page.locator('.invitation.botanical');
    await expect(theme).toBeVisible();
    const cover = theme.locator('.invitation-hero');
    await expect(cover.locator('.invitation-hero-demo-photo')).toHaveCSS('opacity', '1');
    expect(await cover.evaluate(el => getComputedStyle(el, '::before').pointerEvents)).toBe('none');
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const panelWidth = await page.locator('.invitation-column').evaluate(el => el.clientWidth);
    const cards = theme.locator('#mempelai .experience-couple article');
    await expect(cards).toHaveCount(2);
    for (const index of [0, 1]) {
      const card = cards.nth(index);
      const photo = card.locator(':scope > img');
      await photo.scrollIntoViewIfNeeded();
      await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      const geometry = await card.evaluate(el => {
        const image = el.querySelector('img')!.getBoundingClientRect();
        const name = el.querySelector('h3')!.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        const ornament = getComputedStyle(el, '::after');
        const imageColumn = parseFloat(getComputedStyle(el).gridTemplateColumns.split(' ')[
          getComputedStyle(el.querySelector('img')!).gridColumnStart === '2' ? 1 : 0
        ]);
        const flowerWidth = parseFloat(ornament.width);
        return {
          imageLeft: image.left, imageRight: image.right, imageBottom: image.bottom,
          nameLeft: name.left, nameRight: name.right, nameTop: name.top,
          ornament: ornament.backgroundImage, pointer: ornament.pointerEvents,
          animation: ornament.animationName,
          reservedSide: imageColumn - image.width,
          flowerWidth,
          fits: image.left >= box.left - 1 && image.right <= box.right + 1 &&
            name.left >= box.left - 1 && name.right <= box.right + 1,
        };
      });
      expect(geometry.ornament).toContain('botanical-bouquet.svg');
      expect(geometry.pointer).toBe('none');
      expect(geometry.animation).toBe('none');
      expect(geometry.fits).toBe(true);
      expect(geometry.reservedSide).toBeGreaterThanOrEqual(24);
      expect(geometry.flowerWidth - geometry.reservedSide).toBeLessThanOrEqual(16);
      if (panelWidth >= 360) {
        if (index === 0) expect(geometry.imageRight).toBeLessThanOrEqual(geometry.nameLeft + 1);
        else expect(geometry.imageLeft).toBeGreaterThanOrEqual(geometry.nameRight - 1);
      } else expect(geometry.imageBottom).toBeLessThanOrEqual(geometry.nameTop);
    }
    for (const section of await theme.locator('.invitation-open-content > .invitation-section').all()) {
      const style = await section.evaluate(el => {
        const corner = getComputedStyle(el, '::before');
        return { image: corner.backgroundImage, pointer: corner.pointerEvents };
      });
      expect(style.image).toContain('botanical-bouquet.svg');
      expect(style.pointer).toBe('none');
    }
    expect(await theme.locator('.experience-events').evaluate(el => getComputedStyle(el, '::before').backgroundImage)).toContain('botanical-gate.svg');
    const story = theme.locator('.experience-story');
    if (await story.count()) {
      expect(await story.evaluate(el => getComputedStyle(el, '::before').backgroundImage)).toContain('botanical-vine.svg');
    }
    const gift = theme.locator('#hadiah > h2');
    if (await gift.count()) expect(await gift.evaluate(el => getComputedStyle(el, '::after').backgroundImage)).toContain('botanical-gift.svg');
    const photos = theme.locator('.experience-gallery > figure:not(.experience-gallery-video)');
    if (await photos.count()) {
      await expect(photos.first()).toHaveCSS('opacity', '1');
      const trigger = photos.first().locator('button');
      await trigger.click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (process.env.E2E_RESPONSIVE_SCREENSHOTS === '1') {
      for (const section of await theme.locator('.invitation-open-content > .invitation-section').all()) {
        await testInfo.attach('botanical-' + ((await section.getAttribute('id')) || 'penutup'), {
          body: await section.screenshot({ animations: 'disabled' }), contentType: 'image/png',
        });
      }
    }
    await cards.first().locator('img').evaluate(el => el.remove());
    expect(await cards.first().evaluate(el => getComputedStyle(el, '::after').content)).toBe('none');
  });
}

test('Botanical floral animation runs only in active chapters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/demo/botanical');
  await page.getByRole('button', { name: 'Buka Undangan' }).click();
  const section = page.locator('#mempelai');
  const card = section.locator('.experience-couple article').first();
  await card.scrollIntoViewIfNeeded();
  await expect(section).toHaveAttribute('data-garden-active', 'true');
  await expect(section).toHaveCSS('animation-name', 'BotanicalSectionEnter');
  expect(await section.evaluate(el => getComputedStyle(el, '::before').animationName)).toBe('BotanicalCornerSway');
  expect(await section.evaluate(el => getComputedStyle(el, '::before').animationPlayState)).toBe('running');
  await expect.poll(() => card.evaluate(el => getComputedStyle(el, '::after').animationPlayState)).toBe('running');
  await page.locator('.experience-footer').scrollIntoViewIfNeeded();
  await expect.poll(() => card.evaluate(el => getComputedStyle(el, '::after').animationPlayState)).toBe('paused');
  await expect(section).not.toHaveAttribute('data-garden-active', 'true');
  await card.scrollIntoViewIfNeeded();
  await expect(section).toHaveAttribute('data-garden-active', 'true');
  await expect(section).toHaveCSS('animation-name', 'BotanicalSectionEnter');
  await expect.poll(() => card.evaluate(el => getComputedStyle(el, '::after').animationPlayState)).toBe('running');
});
