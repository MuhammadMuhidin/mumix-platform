import { expect, test } from '@playwright/test';

for (const width of [390, 1280]) {
  test('Minangkala HD photos at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/demo/minangkala');
    const enabled = await page.locator('.invitation.minangkala').count();
    if (process.env.E2E_MINANGKALA_VISUAL === '1') expect(enabled, 'Enable Minangkala in disposable test DB').toBe(1);
    else test.skip(!enabled, 'Enable Minangkala in disposable test DB only');
    const cover = page.locator('.invitation-hero-demo-photo');
    await expect(cover).toHaveAttribute('src', /demo-id-2026-minangkala-cover[.]webp[?]v=minang-cover-1$/);
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const portraits = page.locator('.experience-couple img');
    const gallery = page.locator('.experience-gallery img');
    await expect(portraits).toHaveCount(2);
    await expect(gallery).toHaveCount(6);
    const photos = [...await portraits.all(), ...await gallery.all()];
    const roles = ["bride","groom","gallery","gallery-02","gallery-03","gallery-04","gallery-05","gallery-06"];
    const urls = new Set<string>();
    for (const [index, photo] of photos.entries()) {
      await photo.scrollIntoViewIfNeeded();
      const suffix = 'demo-id-2026-minangkala-' + roles[index] + '.webp?v=minangkala-photo-1';
      await expect.poll(async () => (await photo.getAttribute('src'))?.endsWith(suffix)).toBe(true);
      await expect.poll(() => photo.evaluate(el => {
        const img = el as HTMLImageElement;
        return img.complete && Math.max(img.naturalWidth, img.naturalHeight) >= 1536 && Math.min(img.naturalWidth, img.naturalHeight) >= 900;
      })).toBe(true);
      urls.add((await photo.getAttribute('src')) ?? '');
    }
    expect(urls.size).toBe(8);
  });
}
