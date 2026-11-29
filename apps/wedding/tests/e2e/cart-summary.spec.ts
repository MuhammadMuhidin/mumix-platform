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
    await expect(page.getByRole('link', { name: 'Ringkasan ↓', exact: true })).toHaveCount(0);
    const verify = async (items: typeof prices) => {
      const subtotal = items.reduce((sum, item) => sum + item.original, 0);
      const total = items.reduce((sum, item) => sum + item.current, 0);
      await expect(summary.getByText(`Subtotal (${items.length} undangan)`, { exact: true })).toBeVisible();
      await expect(summary.locator('.mumix-cart-breakdown > div').first().locator('dd')).toHaveText(formatPrice.format(subtotal));
      await expect(summary.locator('.mumix-cart-savings dd')).toHaveText('−' + formatPrice.format(subtotal - total));
      await expect(summary.locator('.mumix-cart-total dd')).toHaveText(formatPrice.format(total));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    await verify(prices);
    await expect(summary).toContainText('Masa aktif undangan 1 bulan sejak diterbitkan (LIVE).');
    if (width > 704) await expect(summary).toHaveCSS('position', 'sticky');
    for (const item of prices) {
      const row = page.locator('.mumix-cart-items li').filter({ has: page.getByRole('heading', { name: item.name, exact: true }) });
      await expect(row.getByRole('link', { name: 'Lihat demo ' + item.name })).toHaveAttribute('href', /^\/demo\//);
      await expect(row.locator('.mumix-cart-thumbnail')).toHaveCSS('background-image', /demo-id-2026-.*-cover\.webp/);
      await expect(row.locator('s')).toContainText(formatPrice.format(item.original));
      await expect(row.locator('strong')).toContainText(formatPrice.format(item.current));
      await expect(row.getByRole('button', { name: 'Hapus ' + item.name })).toBeVisible();
    }
    const checkout = summary.getByRole('link', { name: 'Checkout via WhatsApp' });
    await expect(checkout).toHaveAttribute('href', /^https:\/\/wa\.me\/[1-9]\d+\?text=/);
    const href = await checkout.getAttribute('href');
    const message = new URL(href ?? '').searchParams.get('text');
    for (const item of prices) expect(message).toContain(item.name + ': 1 undangan × ' + formatPrice.format(item.current));
    expect(message).toContain('Total pesanan: ' + formatPrice.format(prices.reduce((sum, item) => sum + item.current, 0)));
    const firstRow = page.locator('.mumix-cart-items li').filter({ has: page.getByRole('heading', { name: prices[0].name, exact: true }) });
    await firstRow.getByRole('button', { name: 'Tambah jumlah ' + prices[0].name }).click();
    await expect(summary.getByText('Subtotal (3 undangan)', { exact: true })).toBeVisible();
    await expect(summary.locator('.mumix-cart-total dd')).toHaveText(formatPrice.format(prices[0].current * 2 + prices[1].current));
    expect(new URL((await checkout.getAttribute('href')) ?? '').searchParams.get('text')).toContain(prices[0].name + ': 2 undangan');
    await page.reload();
    await expect(firstRow.getByLabel('Jumlah ' + prices[0].name, { exact: true })).toHaveText('2');
    await firstRow.getByRole('button', { name: 'Kurangi jumlah ' + prices[0].name }).click();
    await verify(prices);
    await page.getByRole('button', { name: 'Hapus ' + prices[0].name, exact: true }).click();
    await verify(prices.slice(1));
    await page.getByRole('button', { name: 'Hapus ' + prices[1].name, exact: true }).click();
    await expect(summary).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Keranjang kosong' })).toBeVisible();
    await page.getByRole('button', { name: 'Urungkan' }).click();
    await verify(prices.slice(1));
    await expect(page.locator('.mumix-cart-items li')).toHaveCount(1);
    await page.reload();
    await verify(prices.slice(1));
    await expect(page.getByRole('button', { name: 'Urungkan' })).toHaveCount(0);
  });
}
