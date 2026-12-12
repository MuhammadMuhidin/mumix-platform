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

test('product details open in a modal without moving the collection cards or page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/collections');
    await expect(page.getByRole('heading', { name: 'Semua tema, fitur lengkap' })).toHaveCount(0);
    await expect(page.locator('.mumix-product-footer, .mumix-product-faq, #spesifikasi-undangan, .mumix-product-info')).toHaveCount(0);
    const cards = page.locator('.mumix-theme-card');
    await expect(cards).toHaveCount(6);
    const trigger = cards.first().getByRole('button', { name: 'Lihat detail yang didapat' });
    await expect(trigger).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(trigger).toHaveCSS('border-top-width', '0px');
    await expect(trigger.locator('.mumix-card-info-icon')).toBeVisible();
    await expect(cards.first().getByRole('button', { name: 'Masukkan keranjang' })).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await trigger.scrollIntoViewIfNeeded();
    const geometry = () => cards.evaluateAll(nodes => nodes.map(node => {
      const card = node as HTMLElement;
      return { top: card.offsetTop, width: card.offsetWidth, height: card.offsetHeight };
    }));
    const before = await geometry();
    const scroll = await page.evaluate(() => window.scrollY);
    await trigger.click();
    const modal = page.getByRole('dialog', { name: 'Detail yang didapat' });
    await expect(modal).toBeVisible();
    await expect(modal.locator('.mumix-product-features li')).toHaveCount(16);
    await expect(modal.getByText('Unduh arsip Excel', { exact: true })).toBeVisible();
    await expect(modal.getByText('Google Maps', { exact: true })).toBeVisible();
    await expect(modal).toContainText('Maksimal 13 foto');
    await expect(modal).toContainText('hingga 10 foto galeri');
    await expect(modal).toContainText('Maksimal 1 video MP4');
    await expect(modal).toContainText('Maksimal 2 acara');
    expect(await geometry()).toEqual(before);
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await modal.locator('.mumix-product-modal-content').evaluate(node => { node.scrollTop = node.scrollHeight; });
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await expect(page).toHaveURL(/\/collections$/);
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await geometry()).toEqual(before);
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);

    await trigger.click();
    await modal.getByRole('button', { name: 'Tutup detail' }).click();
    await expect(modal).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await trigger.click();
    await modal.getByRole('button', { name: 'Tutup', exact: true }).click();
    await expect(modal).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    // The full-viewport dialog wrapper is the outside-click surface.
    await page.mouse.click(2, 2);
    await expect(modal).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await expect(page.getByRole('heading', { name: 'Spesifikasi produk' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.locator('.mumix-theme-card').first().getByRole('button', { name: 'Masukkan keranjang' }).click();
  await expect(page.locator('.mumix-theme-card').first().getByText('Sudah di keranjang', { exact: false })).toBeVisible();
  await expect(page).toHaveURL(/\/collections$/);
});

test('cart buttons stay on one line and toast remains near the viewport top after scrolling', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/collections');
    await page.evaluate(() => localStorage.removeItem('temu-janji-cart'));
    await page.reload();
    const cards = page.locator('.mumix-theme-card');
    await expect(cards).toHaveCount(6);
    await expect(page.locator('.mumix-card-demo-caption')).toHaveCount(0);
    const button = cards.last().getByRole('button', { name: 'Masukkan keranjang' });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toHaveCSS('white-space', 'nowrap');
    expect(await button.evaluate(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      const bounds = node.getBoundingClientRect();
      return range.getClientRects().length === 1 && text.left >= bounds.left && text.right <= bounds.right;
    })).toBe(true);
    const scroll = await page.evaluate(() => window.scrollY);
    await button.click();
    const toast = page.locator('.mumix-cart-toast');
    await expect(toast.getByRole('status')).toContainText('ditambahkan ke keranjang');
    await expect(toast.getByRole('link', { name: 'Lihat keranjang' })).toHaveAttribute('href', '/cart');
    await expect(toast).toHaveCSS('position', 'fixed');
    const bounds = await toast.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds?.y).toBeLessThan(110);
    expect(bounds?.height).toBeLessThan(100);
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await toast.getByRole('button', { name: 'Tutup notifikasi' }).click();
    await expect(toast).toHaveCount(0);
    await expect(cards.last().getByText('Sudah di keranjang', { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});


test('mobile collection ends just above the dock with clickable last-row cart buttons', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/collections');
    await page.evaluate(() => localStorage.removeItem('temu-janji-cart'));
    await page.reload();
    const cards = page.locator('.mumix-theme-card');
    await expect(cards).toHaveCount(6);
    const dock = page.getByRole('navigation', { name: 'Navigasi bawah' });
    await expect(dock).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => cards.last().evaluate(node => {
      const nav = document.querySelector('.mumix-bottom-nav');
      return nav ? nav.getBoundingClientRect().top - node.getBoundingClientRect().bottom : -1;
    })).toBeGreaterThanOrEqual(8);
    const gap = await cards.last().evaluate(node => {
      const nav = document.querySelector('.mumix-bottom-nav');
      return nav ? nav.getBoundingClientRect().top - node.getBoundingClientRect().bottom : Infinity;
    });
    expect(gap).toBeLessThanOrEqual(32);
    for (const card of [cards.nth(4), cards.nth(5)]) {
      const button = card.getByRole('button', { name: 'Masukkan keranjang' });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect(await button.evaluate(node => {
        const nav = document.querySelector('.mumix-bottom-nav');
        return !!nav && node.getBoundingClientRect().bottom < nav.getBoundingClientRect().top;
      })).toBe(true);
      await button.click({ trial: true });
    }
    await cards.last().getByRole('button', { name: 'Masukkan keranjang' }).click();
    await expect(cards.last().getByText('Sudah di keranjang', { exact: false })).toBeVisible();
  }
});
