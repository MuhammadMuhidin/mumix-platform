import { expect, test } from '@playwright/test';

const amount = (text: string) => Number(text.replace(/\D/g, ''));
const formatPrice = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

for (const width of [390, 1280]) {
  test(`cart summary reflects catalog prices and removal at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/collections');
    await page.evaluate(() => localStorage.removeItem('temu-janji-cart'));
    await page.reload();
    const cards = page.locator('.mumix-theme-card');
    const prices: { name: string; original: number; current: number }[] = [];
    for (let i = 0; i < 2; i++) {
      const card = cards.nth(i);
      prices.push({
        name: await card.getByRole('heading').innerText(),
        original: amount(await card.locator('.mumix-price s').innerText()),
        current: amount(await card.locator('.mumix-price strong').innerText()),
      });
      await card.getByRole('button', { name: 'Masukkan keranjang' }).click();
    }
    await page.goto('/cart');
    const summary = page.getByRole('complementary', { name: 'Ringkasan pesanan' });
    await expect(summary).toBeVisible();
    const verify = async (items: typeof prices) => {
      const subtotal = items.reduce((sum, item) => sum + item.original, 0);
      const total = items.reduce((sum, item) => sum + item.current, 0);
      await expect(summary.getByText(`Subtotal (${items.length} tema)`, { exact: true })).toBeVisible();
      await expect(summary.locator('.mumix-cart-breakdown > div').first().locator('dd')).toHaveText(formatPrice.format(subtotal));
      await expect(summary.locator('.mumix-cart-savings dd')).toHaveText('−' + formatPrice.format(subtotal - total));
      await expect(summary.locator('.mumix-cart-total dd')).toHaveText(formatPrice.format(total));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    await verify(prices);
    await expect(summary.getByRole('link', { name: 'Checkout via WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/[1-9]\d+\?text=/);
    await page.getByRole('button', { name: 'Hapus ' + prices[0].name, exact: true }).click();
    await verify(prices.slice(1));
    await page.getByRole('button', { name: 'Hapus ' + prices[1].name, exact: true }).click();
    await expect(summary).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Keranjang kosong' })).toBeVisible();
  });
}
