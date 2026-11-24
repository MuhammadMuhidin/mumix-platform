import { expect, test } from '@playwright/test';

test('collection cards show six distinct angled phone previews without mobile overflow', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/collections');

    const cards = page.locator('.mumix-theme-card');
    await expect(cards).toHaveCount(6);
    const angles = new Set<string>();

    for (const card of await cards.all()) {
      const art = card.locator('.mumix-catalog-art');
      const phone = art.locator('.mumix-phone-mockup');
      await expect(art).toHaveAttribute('aria-hidden', 'true');
      await expect(phone).toBeVisible();
      await expect(phone.locator('.mumix-phone-screen')).toBeVisible();
      await expect(phone.locator('.mumix-phone-island')).toHaveCount(1);
      await expect(phone.locator('.mumix-phone-couple > span')).toHaveCount(3);

      const angle = await phone.evaluate(node =>
        getComputedStyle(node).getPropertyValue('--phone-angle').trim());
      expect(angle).toMatch(new RegExp('^-?[0-9]+deg$'));
      angles.add(angle);
      await expect(card.locator('.mumix-card-demo-link'))
        .toHaveAttribute('href', new RegExp('^/demo/'));
    }

    expect(angles.size).toBe(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  await page.getByRole('link', { name: 'Lihat demo Botanical' }).click();
  await expect(page).toHaveURL(new RegExp('/demo/botanical$'));
});

test('collection phone covers remain visible with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/collections');
  const phone = page.locator('.mumix-phone-mockup').first();
  await expect(phone).toBeVisible();
  await expect(phone).toHaveCSS('transition-duration', '0s');
});

test('collection exposes shared benefits, product specifications and FAQ without interfering with theme selection', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/collections');
    await expect(page.getByRole('heading', { name: 'Semua tema, fitur lengkap' })).toBeVisible();
    await expect(page.locator('.mumix-product-features li')).toHaveCount(15);
    const cards = page.locator('.mumix-theme-card');
    await expect(cards).toHaveCount(6);
    const first = cards.first();
    const details = first.locator('.mumix-card-inclusions');
    await expect(details).not.toHaveAttribute('open', '');
    await details.locator('summary').click();
    await expect(details).toHaveAttribute('open', '');
    await expect(details.getByText('Google Maps', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/collections$/);
    await expect(cards.nth(1).locator('.mumix-card-inclusions')).not.toHaveAttribute('open', '');
    await details.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(details).not.toHaveAttribute('open', '');
    const specs = page.locator('#spesifikasi-undangan');
    await expect(specs).toContainText('Maksimal 10 foto');
    await expect(specs).toContainText('hingga 7 foto galeri');
    await expect(specs).toContainText('Maksimal 1 video MP4');
    await expect(specs).toContainText('Maksimal 2 acara');
    const faq = page.locator('.mumix-product-faq details').first();
    await faq.locator('summary').click();
    await expect(faq.locator('p')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.locator('.mumix-theme-card').first().getByRole('button', { name: 'Masukkan keranjang' }).click();
  await expect(page.locator('.mumix-theme-card').first().getByText('Sudah di keranjang', { exact: false })).toBeVisible();
  await expect(page).toHaveURL(/\/collections$/);
});
