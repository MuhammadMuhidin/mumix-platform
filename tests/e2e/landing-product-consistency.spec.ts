import { expect, test } from '@playwright/test';

test('landing and collections describe the same invitation features and limits', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Rayakan hari bahagiamu' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mulai usaha digitalmu' })).toBeVisible();
    const landing = page.locator('.mumix-home-proof');
    await expect(landing.locator('.mumix-home-proof-card')).toHaveCount(6);
    const labels = await landing.locator('.mumix-home-proof-features li').allTextContents();
    expect(labels).toHaveLength(15);
    expect(new Set(labels).size).toBe(15);
    await expect(landing).toContainText('Maksimal 13 foto');
    await expect(landing).toContainText('hingga 10 foto galeri');
    await expect(landing).toContainText('Maksimal 2 acara');
    await expect(landing).toContainText('WhatsApp dengan nama tamu personal');
    await expect(landing).toContainText('1 video MP4');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const faq = page.locator('.mumix-home-faq');
    await faq.getByText('Berapa lama masa aktif undangan?', { exact: true }).click();
    await expect(faq.getByText('Masa aktif undangan 1 bulan sejak diterbitkan (LIVE).', { exact: true })).toBeVisible();
    await faq.getByText('Apakah undangan bisa diedit setelah diterbitkan?', { exact: true }).click();
    await expect(faq.getByText(/Setelah diterbitkan, seluruh data undangan terkunci/)).toBeVisible();
    await faq.getByText('Apakah ada biaya tambahan?', { exact: true }).click();
    await expect(faq.getByText('Harga yang tampil sudah all-in untuk seluruh fitur undangan selama masa aktif, tanpa biaya tambahan.', { exact: true })).toBeVisible();
    const link = landing.getByRole('link', { name: 'Lihat koleksi dan detail tema' });
    await expect(link).toHaveAttribute('href', '/collections');
    await link.click();
    await expect(page).toHaveURL(/\/collections$/);
    await expect(page.locator('#spesifikasi-undangan')).toHaveCount(0);
    await page.locator('.mumix-card-inclusions').first().click();
    const modal = page.getByRole('dialog', { name: 'Detail yang didapat' });
    await expect(modal).toBeVisible();
    expect((await modal.locator('.mumix-product-features li').allTextContents()).sort()).toEqual(labels.sort());
    await expect(modal).toContainText('Maksimal 13 foto');
    await expect(modal).toContainText('hingga 10 foto galeri');
    await expect(modal).toContainText('Maksimal 1 video MP4');
    await expect(modal).toContainText('Maksimal 2 acara');
    await expect(modal).toContainText('WhatsApp dengan nama tamu personal');
    await expect(modal).toContainText('Setelah diterbitkan, seluruh data undangan terkunci.');
    await expect(modal).toContainText('Masa aktif undangan 1 bulan sejak diterbitkan (LIVE).');
    await expect(modal).toContainText('Harga yang tampil sudah all-in untuk seluruh fitur undangan selama masa aktif, tanpa biaya tambahan.');
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Spesifikasi produk' })).toHaveCount(0);
  }
});
