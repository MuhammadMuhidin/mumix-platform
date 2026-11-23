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
