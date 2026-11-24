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
    expect(background).toContain('demo-id-2026-' + theme + '-cover.webp?v=hd-hijab-101');
  }
});

test('Landing featured cards and thumbnail use the same cover photos as Collections', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/collections');
    const covers = new Map<string, string>();
    for (const theme of themes) {
      const art = page.locator('.mumix-art--' + theme);
      await expect(art).toBeVisible();
      covers.set(theme, await art.evaluate(element =>
        getComputedStyle(element).getPropertyValue('--art-image').trim()));
    }

    await page.goto('/');
    const cards = page.locator('.mumix-feature-preview');
    await expect(cards).toHaveCount(3);
    for (const theme of ['botanical', 'velvet-rose', 'ivory-studio']) {
      const card = cards.filter({ has: page.locator('.mumix-feature-preview-content') })
        .and(page.locator('.mumix-art--' + theme));
      const cover = covers.get(theme);
      expect(cover).toContain('demo-id-2026-' + theme + '-cover.webp');
      await expect(card).toHaveAttribute('href', '/demo/' + theme);
      await expect(card).toHaveCSS('background-image', new RegExp('demo-id-2026-' + theme + '-cover\\.webp'));
      expect(await card.evaluate(element =>
        getComputedStyle(element).getPropertyValue('--art-image').trim())).toBe(cover);
    }
    const thumb = page.locator('.mumix-hero-floating-thumb');
    await expect(thumb).toHaveCSS('background-image', /demo-id-2026-botanical-cover\.webp/);
    expect(await thumb.evaluate(element =>
      getComputedStyle(element).getPropertyValue('--art-image').trim())).toBe(covers.get('botanical'));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

for (const theme of themes) {
  test(theme + ': distinct cover, bride, groom and six gallery photos', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/demo/' + theme);
    const cover = page.locator('.invitation-hero-demo-photo');
    await expect(cover).toBeVisible();
    const hero = page.locator('.invitation-hero');
    await expect(hero).toHaveCSS('background-image', 'none');
    const after = await hero.evaluate(element => getComputedStyle(element, '::after').backgroundImage);
    if (theme === 'ivory-studio') {
      expect(await hero.evaluate(element => getComputedStyle(element, '::after').content)).toBe('none');
    } else {
      expect(after).not.toContain('/storefront/');
    }
    await expect(cover).toHaveCSS('background-image', /cover\.webp\?v=hd-hijab-101/);
    await expect(cover).toHaveCSS('background-image',
      new RegExp('demo-id-2026-' + theme + '-cover\\.webp'));

    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    await expect(page.locator('.invitation-open-content')).toBeVisible();

    const coupleImages = page.locator('.experience-couple img');
    await expect(coupleImages).toHaveCount(2);
    await expect(coupleImages.nth(0)).toHaveAttribute('src',
      new RegExp('demo-id-2026-' + theme + '-bride\\.webp\\?v=hd-portrait-clarity-1
    await expect(coupleImages.nth(1)).toHaveAttribute('src',
      new RegExp('demo-id-2026-' + theme + '-groom\\.webp\\?v=hd-portrait-clarity-1);

    const gallery = page.locator('.experience-gallery img');
    await expect(gallery).toHaveCount(6);
    await expect(gallery.first()).toHaveAttribute('src',
      new RegExp('demo-id-2026-' + theme + '-gallery\\.webp'));

    for (let index = 1; index < 6; index++) {
      const role = 'gallery-' + String(index + 1).padStart(2, '0');
      await expect(gallery.nth(index)).toHaveAttribute('src',
        new RegExp('demo-id-2026-' + theme + '-' + role + '\\.webp'));
    }

    const coverUrl = '/storefront/demo-id-2026-' + theme + '-cover.webp?v=hd-hijab-101';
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

for (const width of [390, 1280]) {
  test('Nocturne: HD portraits render without blur or scaling at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/demo/nocturne');
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const portraits = page.locator('.experience-couple img');
    await expect(portraits).toHaveCount(2);
    for (const portrait of await portraits.all()) {
      await portrait.scrollIntoViewIfNeeded();
      await expect(portrait).toHaveAttribute('src', /demo-id-2026-nocturne-(bride|groom)[.]webp[?]v=hd-portrait-clarity-1$/);
      await expect.poll(() => portrait.evaluate(node => {
        const image = node as HTMLImageElement;
        return image.complete && image.naturalWidth >= 900 && image.naturalHeight >= 1536;
      })).toBe(true);
      for (const surface of [portrait, portrait.locator('..')]) {
        await expect(surface).toHaveCSS('filter', 'none');
        await expect(surface).toHaveCSS('transform', 'none');
        await expect(surface).toHaveCSS('opacity', '1');
      }
    }
  });
}
));
    await expect(coupleImages.nth(1)).toHaveAttribute('src',
      new RegExp('demo-id-2026-' + theme + '-groom\\.webp\\?v=hd-portrait-clarity-1

    const gallery = page.locator('.experience-gallery img');
    await expect(gallery).toHaveCount(6);
    await expect(gallery.first()).toHaveAttribute('src',
      new RegExp('demo-id-2026-' + theme + '-gallery\\.webp'));

    for (let index = 1; index < 6; index++) {
      const role = 'gallery-' + String(index + 1).padStart(2, '0');
      await expect(gallery.nth(index)).toHaveAttribute('src',
        new RegExp('demo-id-2026-' + theme + '-' + role + '\\.webp'));
    }

    const coverUrl = '/storefront/demo-id-2026-' + theme + '-cover.webp?v=hd-hijab-101';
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

for (const width of [390, 1280]) {
  test('Nocturne: HD portraits render without blur or scaling at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/demo/nocturne');
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const portraits = page.locator('.experience-couple img');
    await expect(portraits).toHaveCount(2);
    for (const portrait of await portraits.all()) {
      await portrait.scrollIntoViewIfNeeded();
      await expect(portrait).toHaveAttribute('src', /demo-id-2026-nocturne-(bride|groom)[.]webp[?]v=hd-portrait-clarity-1$/);
      await expect.poll(() => portrait.evaluate(node => {
        const image = node as HTMLImageElement;
        return image.complete && image.naturalWidth >= 900 && image.naturalHeight >= 1536;
      })).toBe(true);
      for (const surface of [portrait, portrait.locator('..')]) {
        await expect(surface).toHaveCSS('filter', 'none');
        await expect(surface).toHaveCSS('transform', 'none');
        await expect(surface).toHaveCSS('opacity', '1');
      }
    }
  });
}
));

    const gallery = page.locator('.experience-gallery img');
    await expect(gallery).toHaveCount(6);
    await expect(gallery.first()).toHaveAttribute('src',
      new RegExp('demo-id-2026-' + theme + '-gallery\\.webp'));

    for (let index = 1; index < 6; index++) {
      const role = 'gallery-' + String(index + 1).padStart(2, '0');
      await expect(gallery.nth(index)).toHaveAttribute('src',
        new RegExp('demo-id-2026-' + theme + '-' + role + '\\.webp'));
    }

    const coverUrl = '/storefront/demo-id-2026-' + theme + '-cover.webp?v=hd-hijab-101';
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

for (const width of [390, 1280]) {
  test('Nocturne: HD portraits render without blur or scaling at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/demo/nocturne');
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const portraits = page.locator('.experience-couple img');
    await expect(portraits).toHaveCount(2);
    for (const portrait of await portraits.all()) {
      await portrait.scrollIntoViewIfNeeded();
      await expect(portrait).toHaveAttribute('src', /demo-id-2026-nocturne-(bride|groom)[.]webp[?]v=hd-portrait-clarity-1$/);
      await expect.poll(() => portrait.evaluate(node => {
        const image = node as HTMLImageElement;
        return image.complete && image.naturalWidth >= 900 && image.naturalHeight >= 1536;
      })).toBe(true);
      for (const surface of [portrait, portrait.locator('..')]) {
        await expect(surface).toHaveCSS('filter', 'none');
        await expect(surface).toHaveCSS('transform', 'none');
        await expect(surface).toHaveCSS('opacity', '1');
      }
    }
  });
}
