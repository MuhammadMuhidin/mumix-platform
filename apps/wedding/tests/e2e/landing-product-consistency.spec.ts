import { expect, test } from '@playwright/test';

test('landing and collections describe the same invitation features and limits', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Rayakan hari bahagiamu' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mulai usaha digitalmu' })).toBeVisible();
    const footer = page.locator('footer.mumix-ecosystem-footer');
    await expect(footer).toHaveCount(1);
    await expect(footer.getByRole('link')).toHaveCount(3);
    await expect(footer.getByRole('link', {name:/^© 2022–\d{4} MUMIX$/})).toHaveAttribute('href','https://www.mumix.biz.id/');
    await expect(footer.getByRole('link', {name:'WhatsApp',exact:true})).toHaveAttribute('href','https://wa.me/6288808309366');
    await expect(footer.getByRole('link', {name:'WhatsApp',exact:true})).toHaveAttribute('target','_blank');
    await expect(footer.getByRole('link', {name:'WhatsApp',exact:true})).toHaveAttribute('rel','noopener noreferrer');
    await expect(footer.getByRole('link', {name:'Email',exact:true})).toHaveAttribute('href','mailto:dummy.porpose@gmail.com');
    await expect(footer).not.toContainText('+6288808309366');
    await expect(footer).not.toContainText('dummy.porpose@gmail.com');
    await expect(footer.locator('.mumix-footer-copyright')).toHaveText(/^© 2022–\d{4} MUMIX$/);
    if ((page.viewportSize()?.width ?? 0) <= 704) {
      await expect(footer.locator('.mumix-footer-main')).toHaveCSS('align-items','center');
      await expect(footer.locator('.mumix-footer-main')).toHaveCSS('text-align','center');
      await expect(footer.locator('.mumix-footer-contacts')).toHaveCSS('justify-content','center');
    }
    await expect(footer.locator('nav')).toHaveCount(0);
    const landing = page.locator('.mumix-home-proof');
    await expect(landing.locator('.mumix-home-proof-card')).toHaveCount(6);
    const labels = await landing.locator('.mumix-home-proof-features li').allTextContents();
    expect(labels).toHaveLength(16);
    expect(labels).toContain('Unduh arsip Excel');
    expect(new Set(labels).size).toBe(16);
    await expect(landing).toContainText('Maksimal 13 foto');
    await expect(landing).toContainText('hingga 10 foto galeri');
    await expect(landing).toContainText('Maksimal 2 acara');
    await expect(landing).toContainText('WhatsApp dengan nama tamu personal');
    await expect(landing).toContainText('1 video MP4');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const archive = landing.locator('.mumix-home-archive');
    await expect(archive.getByRole('heading', { name: 'Arsip kenangan pernikahan' })).toBeVisible();
    await expect(archive).toContainText('Excel (.xlsx)');
    await expect(archive).toContainText('Riwayat Pesanan');
    const faq = page.locator('.mumix-home-faq');
    await faq.getByText('Apakah ucapan dan data kehadiran tamu bisa diunduh?', { exact: true }).click();
    await expect(faq.getByText(/Setelah undangan berstatus EXPIRED/)).toBeVisible();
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
    await expect(modal.locator('.mumix-product-features')).toContainText('Unduh arsip Excel');
    await expect(modal).toContainText('Unduh seluruh data kehadiran dan ucapan dalam satu file Excel (.xlsx) melalui Riwayat Pesanan setelah undangan kedaluwarsa.');
    await expect(modal).toContainText('Maksimal 13 foto');
    await expect(modal).toContainText('hingga 10 foto galeri');
    await expect(modal).toContainText('Maksimal 1 video MP4');
    await expect(modal).toContainText('Maksimal 2 acara');
    await expect(modal).toContainText('WhatsApp dengan nama tamu personal');
    await expect(modal).toContainText('Setelah diterbitkan, seluruh data undangan terkunci.');
    await expect(modal).toContainText('Masa aktif undangan 1 bulan sejak diterbitkan (LIVE).');
    await expect(modal).toContainText('Harga yang tampil sudah all-in untuk seluruh fitur undangan selama masa aktif, tanpa biaya tambahan.');
    await expect(modal.getByRole('button')).toHaveCount(1);
    await modal.getByRole('button', { name: 'Tutup', exact: true }).click();
    await expect(modal).toBeHidden();
    await expect(page.locator('.mumix-card-inclusions').first()).toBeFocused();
    await page.locator('.mumix-card-inclusions').first().click();
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Spesifikasi produk' })).toHaveCount(0);
  }
});

test('mobile storefront navigation remains fixed to viewport bottom while scrolling and navigating', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const route of ['/', '/collections', '/cart']) {
    await page.goto(route);
    const dock = page.getByRole('navigation', { name: 'Navigasi bawah' });
    await expect(dock).toBeVisible();
    const assertDock = async () => {
      await expect.poll(async () => dock.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return getComputedStyle(el).position === 'fixed' &&
          rect.top > window.innerHeight / 2 &&
          window.innerHeight - rect.bottom >= -1 &&
          window.innerHeight - rect.bottom < 40;
      })).toBe(true);
    };
    await assertDock();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await assertDock();
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByRole('navigation', { name: 'Navigasi bawah', includeHidden: true })).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Navigasi utama' })).toBeVisible();
});
