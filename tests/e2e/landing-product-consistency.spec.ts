import { expect, test } from '@playwright/test';

test('landing and collections describe the same invitation features and limits', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    const landing = page.locator('.mumix-home-proof');
    await expect(landing.locator('.mumix-home-proof-card')).toHaveCount(6);
    const labels = await landing.locator('.mumix-home-proof-features li').allTextContents();
    expect(labels).toHaveLength(15);
    expect(new Set(labels).size).toBe(15);
    await expect(landing).toContainText('Maksimal 10 foto');
    await expect(landing).toContainText('hingga 7 foto galeri');
    await expect(landing).toContainText('Maksimal 2 acara');
    await expect(landing).toContainText('1 video MP4');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const link = landing.getByRole('link', { name: 'Lihat spesifikasi produk lengkap' });
    await expect(link).toHaveAttribute('href', '/collections#spesifikasi-undangan');
    await link.click();
    await expect(page.locator('#spesifikasi-undangan')).toBeVisible();
    const trigger = page.locator('.mumix-card-inclusions').first();
    // The current main uses a disclosure; PR #110 replaces it with a modal.
    // Check the rendered feature labels in either presentation.
    if (await trigger.evaluate(node => node.tagName === 'DETAILS')) {
      await trigger.locator('summary').click();
      expect((await trigger.locator('li').allTextContents()).sort()).toEqual(labels.sort());
    } else {
      await trigger.click();
      const modal = page.getByRole('dialog', { name: 'Detail yang didapat' });
      await expect(modal).toBeVisible();
      expect((await modal.locator('.mumix-product-features li').allTextContents()).sort()).toEqual(labels.sort());
      await page.keyboard.press('Escape');
    }
    const specs = page.locator('#spesifikasi-undangan');
    await expect(specs).toContainText('Maksimal 10 foto');
    await expect(specs).toContainText('hingga 7 foto galeri');
    await expect(specs).toContainText('Maksimal 1 video MP4');
    await expect(specs).toContainText('Maksimal 2 acara');
  }
});
