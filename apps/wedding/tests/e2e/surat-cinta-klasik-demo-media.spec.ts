import { expect, test } from '@playwright/test';

for (const width of [390, 1280]) {
  test('Surat Cinta Klasik: complete demo album at ' + width + 'px', async ({ page }) => {
    test.skip(process.env.E2E_SURAT_CINTA_KLASIK_VISUAL !== '1', 'Enable the theme in an isolated test catalog first.');
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/demo/surat-cinta-klasik');
    await expect(page.locator('.invitation-hero img').first()).toHaveAttribute('src', /surat-cinta-klasik-cover[.]webp/);
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const portraits = page.locator('#mempelai .experience-couple img');
    await expect(portraits).toHaveCount(2);
    await expect(portraits.nth(0)).toHaveAttribute('src', /surat-cinta-klasik-bride[.]webp[?]v=hd-portrait-1$/);
    await expect(portraits.nth(1)).toHaveAttribute('src', /surat-cinta-klasik-groom[.]webp[?]v=hd-portrait-1$/);
    for (const portrait of await portraits.all()) {
      await portrait.scrollIntoViewIfNeeded();
      await expect.poll(() => portrait.evaluate((img: HTMLImageElement) =>
        img.complete && img.naturalWidth >= 1024 && img.naturalHeight >= 1536)).toBe(true);
      await expect(portrait).toHaveCSS('filter', 'none');
    }
    const gallery = page.locator('#galeri .experience-gallery img');
    await expect(gallery).toHaveCount(6);
    await expect(gallery.first()).toHaveAttribute('src', /surat-cinta-klasik-gallery[.]webp/);
    const urls = new Set<string>();
    for (const photo of [...await portraits.all(), ...await gallery.all()]) {
      await photo.scrollIntoViewIfNeeded();
      await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      urls.add(await photo.getAttribute('src') ?? '');
    }
    expect(urls.size).toBe(8);
    await expect(page.locator('#galeri .experience-gallery-video video')).toHaveAttribute('src', /demo-wedding[.]mp4/);
    await gallery.last().click();
    await expect(page.locator('.gallery-lightbox')).toBeVisible();
    await expect(page.locator('.gallery-lightbox-image')).toHaveAttribute('src', /surat-cinta-klasik-gallery-06[.]svg/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.gallery-lightbox')).toBeHidden();
  });
}
