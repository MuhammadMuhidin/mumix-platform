import { setInitialPassword } from './password-email';
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, url: string, email: string, password: string) {
  await page.goto(url);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Kata sandi', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${url.replace('/login', '')}/?$`));
}

test('checkout WhatsApp uses only active themes from the browser cart', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Koleksi undangan' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Pilih desain' }).click();
  await expect(page).toHaveURL(/\/collections$/);
  await expect(page.getByRole('heading', { name: 'Koleksi undangan' })).toBeVisible();
  await page.evaluate(() => localStorage.setItem('temu-janji-cart', JSON.stringify(['pensiun'])));
  await page.reload();
  await page.getByRole('button', { name: 'Masukkan keranjang' }).first().click();
  await page.getByRole('button', { name: 'Masukkan keranjang' }).first().click();
  await page.getByRole('link', { name: 'Keranjang (2)' }).click();
  await page.getByRole('button', { name: 'Hapus Nocturne' }).click();
  const checkout = page.getByRole('link', { name: 'Checkout via WhatsApp' });
  await expect(checkout).toHaveAttribute('href', /^https:\/\/wa\.me\/[1-9]\d+\?text=/);
  const href = await checkout.getAttribute('href');
  const message = new URL(href ?? '').searchParams.get('text');
  expect(message).toContain('Botanical');
  expect(message).not.toMatch(/Nocturne|pensiun/);
  await page.reload();
  await expect(checkout).toBeVisible();
});

test('cart shows consistent success toast after removal, including the last item', async ({ page }) => {
  await page.goto('/collections');
  await page.getByRole('button', { name: 'Masukkan keranjang' }).first().click();
  await page.getByRole('button', { name: 'Masukkan keranjang' }).first().click();
  await page.getByRole('link', { name: 'Keranjang (2)' }).click();

  await page.getByRole('button', { name: 'Hapus Nocturne' }).click();
  const toast = page.locator('.mumix-cart-toast');
  await expect(toast).toHaveText(/Nocturne dihapus dari keranjang/);
  await expect(page.getByText('1 undangan di keranjang.')).toBeVisible();

  await toast.getByRole('button', { name: 'Tutup notifikasi' }).click();
  await expect(toast).toHaveCount(0);

  await page.getByRole('button', { name: 'Hapus Botanical' }).click();
  await expect(page.getByRole('heading', { name: 'Keranjang kosong' })).toBeVisible();
  await expect(toast).toHaveText(/Botanical dihapus dari keranjang/);
  await expect(toast.getByRole('link', { name: 'Lihat koleksi' })).toHaveAttribute('href', '/collections');
});


async function expectCompactAccountMenu(page: Page) {
  const menu = page.locator('.mumix-dashboard-account-popover');
  await expect(menu).toHaveCSS('display', 'grid');
  await expect.poll(() => page.evaluate(() => {
    const bounds = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) throw new Error('Missing account element: ' + selector);
      return element.getBoundingClientRect();
    };
    const trigger = bounds('.mumix-dashboard-account summary');
    const panel = bounds('.mumix-dashboard-account-popover');
    const role = bounds('.mumix-dashboard-account-popover strong');
    const email = bounds('.mumix-dashboard-identity');
    const actions = bounds('.mumix-dashboard-account-actions');
    const logout = bounds('.mumix-dashboard-account-actions button');
    return {
      anchored: Math.abs(trigger.right - panel.right) <= 2 && panel.top >= trigger.bottom && panel.top - trigger.bottom <= 12,
      inViewport: panel.left >= 0 && panel.right <= window.innerWidth + 1,
      compact: panel.width <= 280 && panel.height <= 260,
      identityRow: Math.abs(role.left - email.left) <= 1 && email.top >= role.bottom - 1,
      actionsBelowIdentity: actions.top >= email.bottom && logout.top >= actions.top,
      touchTarget: logout.height >= 44 && trigger.height >= 44,
      noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
    };
  })).toEqual({
    anchored: true, inViewport: true, compact: true, identityRow: true,
    actionsBelowIdentity: true, touchTarget: true, noHorizontalOverflow: true,
  });
}

test('avatar menu akun admin responsif, dapat ditutup dan logout tetap bekerja', async ({ page }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Kredensial admin E2E wajib disediakan.');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 390, 430, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await login(page, '/admin/login', email, password);
    const avatar = page.getByLabel('Buka menu akun', { exact: true });
    await expect(avatar).toBeVisible();
    await expect(avatar).toHaveCSS('border-radius', '12px');
    await expect(page.locator('.mumix-dashboard-account')).toHaveJSProperty('open', false);
    await expect(page.getByRole('button', { name: 'Keluar', exact: true })).toHaveCount(0);
    await avatar.click();
    const menu = page.locator('.mumix-dashboard-account-popover');
    await expect(menu).toBeVisible();
    await expect(page.locator('.mumix-dashboard-account')).toHaveJSProperty('open', true);
    await expect(menu.getByText('Administrator', { exact: true })).toBeVisible();
    await expect(menu.getByText(email, { exact: true })).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Keluar' })).toBeVisible();
    await expectCompactAccountMenu(page);
    const rect = await menu.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((rect?.x ?? 0) + (rect?.width ?? 0)).toBeLessThanOrEqual(width);

    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(avatar).toBeFocused();
    await avatar.click();
    // Click outside the sticky header/popover without Playwright auto-scrolling content behind it.
    await page.mouse.click(12, 500);
    await expect(menu).toBeHidden();
    await avatar.click();
    await menu.getByRole('button', { name: 'Keluar' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login$/);
  }
});

test('menu admin mobile berupa hamburger dan drawer tanpa ruang kosong', async ({ page }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Kredensial admin E2E wajib disediakan.');

  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, '/admin/login', email, password);

  const toolbar = page.locator('.mumix-dashboard-bar');
  const toggle = page.getByRole('button', { name: 'Buka menu', exact: true });
  const main = page.locator('.mumix-dashboard-content');

  await expect(toolbar).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  // Hamburger only: no visible "Menu" caption, pill, or button border.
  await expect(toggle).toHaveText('');
  await expect(toggle.locator('svg')).toBeVisible();
  await expect(toggle).toHaveCSS('border-top-style', 'none');
  await expect(toggle).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const touchTarget = await toggle.boundingBox();
  expect(touchTarget?.width).toBeGreaterThanOrEqual(44);
  expect(touchTarget?.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator('.mumix-dashboard-side')).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Menu utama' })).toBeHidden();

  // Dashboard harus langsung mengikuti menu ringkas, bukan ada spacer setinggi layar.
  const menuBox = await toolbar.boundingBox();
  const contentBox = await main.boundingBox();
  expect(menuBox).not.toBeNull();
  expect(contentBox).not.toBeNull();
  expect(contentBox?.y ?? 9999).toBeLessThan((menuBox?.y ?? 0) + (menuBox?.height ?? 0) + 4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await toggle.click();
  const drawer = page.getByRole('dialog', { name: 'Menu utama' });
  await expect(drawer).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(drawer.getByRole('link')).toHaveCount(6);
  await expect(drawer.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  await toggle.click();
  await drawer.getByRole('link', { name: 'Data Pelanggan' }).click();
  await expect(page).toHaveURL(/\/admin\?panel=pelanggan$/);
  await expect(drawer).toBeHidden();
  await expect(main.getByRole('heading', { name: 'Data Pelanggan', level: 1 })).toBeVisible();

  await toggle.click();
  await expect(drawer.getByRole('link', { name: 'Data Pelanggan' })).toHaveAttribute('aria-current', 'page');
  await drawer.getByRole('button', { name: 'Tutup', exact: true }).click();
  await expect(drawer).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(toggle).toBeHidden();
  await expect(page.locator('.mumix-dashboard-side')).toBeVisible();
  await expect(page.locator('.mumix-dashboard-side').getByRole('link', { name: 'Data Pelanggan' }))
    .toHaveAttribute('aria-current', 'page');
});

test('login views keep their forms accessible with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dashboard/login');
  await expect(page.getByRole('heading', { name: 'Masuk ke Mumix Wedding' })).toBeVisible();
  await expect(page.locator('.mumix-login-content h1')).toHaveCSS('animation-duration', '0s');
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  const customerPassword = page.getByLabel('Kata sandi', { exact: true });
  await expect(customerPassword).toBeVisible();
  await expect(customerPassword).toHaveAttribute('type', 'password');
  await expect(customerPassword).toHaveAttribute('autocomplete', 'current-password');
  await expect(page.getByRole('button', { name: /^(Lihat|Sembunyikan)$/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Lupa kata sandi?' })).toHaveAttribute('href', '/dashboard/login/lupa-kata-sandi');

  await page.goto('/admin/login');
  await expect(page.getByRole('heading', { name: 'Masuk Admin' })).toBeVisible();
  await expect(page.locator('.mumix-admin-login-panel h1')).toHaveCSS('animation-duration', '0s');
  const adminPassword = page.getByLabel('Kata sandi', { exact: true });
  await expect(adminPassword).toHaveAttribute('type', 'password');
  await expect(adminPassword).toHaveAttribute('autocomplete', 'current-password');
  await expect(page.getByRole('button', { name: /^(Lihat|Sembunyikan)$/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Lupa kata sandi?' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeVisible();
});


test('mobile login admin dan pelanggan konsisten tanpa gambar atau overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const metrics: { width: number; inputHeight: number; buttonHeight: number }[] = [];
  for (const url of ['/dashboard/login', '/admin/login']) {
    await page.goto(url);
    const card = page.locator(url.startsWith('/admin') ? '.mumix-admin-login-panel' : '.mumix-login-content > div');
    await expect(card).toBeVisible();
    await expect(card).toHaveCSS('border-radius', '16px');
    await expect(page.locator('.mumix-login-photo')).toBeHidden();
    await expect(page.getByLabel('Email', { exact: true })).toHaveAttribute('placeholder', 'Masukkan email');
    await expect(page.getByLabel('Kata sandi', { exact: true })).toHaveAttribute('placeholder', 'Masukkan kata sandi');
    const bounds = await card.boundingBox();
    const input = await page.getByLabel('Email', { exact: true }).boundingBox();
    const button = await page.getByRole('button', { name: 'Masuk', exact: true }).boundingBox();
    expect(bounds).not.toBeNull();
    expect(input).not.toBeNull();
    expect(button).not.toBeNull();
    expect(bounds!.x).toBeGreaterThan(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
    metrics.push({ width: bounds!.width, inputHeight: input!.height, buttonHeight: button!.height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
  expect(Math.abs(metrics[0].width - metrics[1].width)).toBeLessThan(2);
  expect(Math.abs(metrics[0].inputHeight - metrics[1].inputHeight)).toBeLessThan(2);
  expect(Math.abs(metrics[0].buttonHeight - metrics[1].buttonHeight)).toBeLessThan(2);
});

test('six theme demos display floating navigation and galleries without filler', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
    await page.goto('/demo/' + theme);
    const nav = page.locator('.experience-nav');
    await expect(nav).toHaveCount(0);
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    await expect(nav).toBeVisible();
    await expect(nav).toHaveCSS('position', 'fixed');
    await expect(nav).toHaveCSS('z-index', '1000');
    await expect(page.locator('.experience-tagline')).toHaveCount(0);
    await expect(page.locator('.experience-gallery figcaption')).toHaveCount(0);
    await expect(page.locator('.experience-gallery img').first()).toHaveAttribute('alt', /^Foto \d+$/);
    await expect(page.locator('.experience-events article .eyebrow')).toHaveCount(0);
    // Timeline dots are inert decorations, not the old filler section numbers.
    await expect(page.locator('.experience-story article > span:not([aria-hidden="true"])')).toHaveCount(0);
    await expect(page.locator('.experience-story .experience-story-dot').first()).toHaveAttribute('aria-hidden', 'true');
    await expect(page.getByText('Dengan penuh cinta', { exact: true })).toHaveCount(0);
    const links = nav.getByRole('link');
    // All visible sections have an icon and accessible text label, without adding decoration text.
    await expect(nav.locator('.experience-nav-icon')).toHaveCount(await links.count());
    await expect(nav.locator('.experience-nav-icon').first()).toHaveAttribute('aria-hidden', 'true');
    await expect(nav).toHaveCSS('border-radius', '999px');
    const count = await links.count();
    expect(count).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < count; i++) {
      const href = await links.nth(i).getAttribute('href');
      expect(href?.startsWith('#')).toBe(true);
      await expect(page.locator(href ?? '#never')).toHaveCount(1);
      await expect(links.nth(i)).not.toHaveText(/^\s*(?:\d{1,2}|[IVX]+)\s*[.\-—]/);
    }
  }
});

test('invitation dock stays compact with icons and shows only the active label', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/demo/botanical');
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const nav = page.locator('.experience-nav');
    await expect(nav).toBeVisible();

    const before = await nav.boundingBox();
    expect(before).not.toBeNull();
    expect(before?.width ?? 999).toBeLessThanOrEqual(450);
    expect(before?.width ?? 999).toBeLessThan(width - 16);

    // PR #69 membuka section Sambutan terlebih dahulu, sehingga link pertama
    // bisa menjadi aktif. Pilih link yang benar-benar nonaktif, bukan indeks tetap.
    const inactive = nav.locator('a:not([aria-current="location"])').first();
    await expect(inactive).toHaveAttribute('aria-label', /.+/);
    await expect(inactive.locator('.experience-nav-label')).toHaveAttribute('aria-hidden', 'true');
    await expect(inactive.locator('.experience-nav-label')).toHaveCSS('max-width', '0px');

    await page.locator('#acara').evaluate((node) => node.scrollIntoView({ behavior: 'instant', block: 'start' }));
    const active = nav.locator('a[href="#acara"]');
    await expect(active).toHaveAttribute('aria-current', 'location');
    await expect(active.locator('.experience-nav-label')).toHaveCSS('opacity', '1');
    await expect(nav.locator('a[aria-current="location"]')).toHaveCount(1);
    await expect(nav.locator('a:not([aria-current="location"]) .experience-nav-label').first())
      .toHaveCSS('opacity', '0');
  }
});

test('admin data tema rejects a crossed-out price below displayed price', async ({ page }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Admin E2E credentials are required');
  await login(page, '/admin/login', email, password);
  await page.getByRole('link', { name: 'Data Tema' }).click();
  await expect(page.getByRole('heading', { name: 'Data Tema', level: 1 })).toBeVisible();
  const botanical = page.locator('.mumix-theme-management-card')
    .filter({ has: page.getByText('Botanical', { exact: true }) });
  await botanical.locator('summary').click();
  await expect(botanical).toHaveJSProperty('open', true);
  await expect(botanical.getByRole('switch', { name: 'Status Botanical' })).toHaveAttribute('aria-checked', 'true');
  await botanical.getByLabel('Harga tampil (Rp)').fill('150000');
  await botanical.getByLabel('Harga coret (Rp)').fill('149000');
  await botanical.getByRole('button', { name: 'Simpan Harga' }).click();
  await expect(botanical.getByRole('alert')).toHaveText(/Harga coret harus lebih besar/);
  await page.goto('/collections');
  await expect(page.getByRole('article')).toHaveCount(6);
});

test('six unique theme atmospheres animate independently and remain decorative on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
    await page.goto('/demo/' + theme);
    const atmosphere = page.locator('.invitation-hero > .theme-atmosphere');
    await expect(atmosphere).toHaveCount(1);
    await expect(atmosphere).toHaveAttribute('aria-hidden', 'true');
    await expect(atmosphere).toHaveCSS('pointer-events', 'none');
    if (theme === 'botanical') {
      await expect(atmosphere.locator('.garden-object')).toHaveCount(2);
      await expect(atmosphere.locator('.garden-petal')).toHaveCount(4);
      await expect(atmosphere.locator('.garden-petal').first()).toHaveCSS('animation-name', 'BotanicalPetalDrift');
    } else {
      const field = page.locator('.theme-microfield');
      await expect(field).toHaveCount(1);
      await expect(field).toHaveAttribute('aria-hidden', 'true');
      await expect(field).toHaveCSS('pointer-events', 'none');
      const particles = field.locator('i');
      await expect(particles).toHaveCount(18);
      await expect(particles.first()).not.toHaveCSS('animation-name', 'none');
      await expect(particles.nth(12)).toHaveCSS('display', 'none');
      const motifs = atmosphere.locator('.theme-atmosphere-item');
      expect(await motifs.count()).toBeGreaterThanOrEqual(30);
      await expect(motifs.first()).not.toHaveCSS('animation-name', 'none');
      await expect(motifs.nth(18)).toHaveCSS('display', 'none');
    }
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    await expect(page.locator('.experience-nav')).toBeVisible();
  }
});

test('reduced motion turns off all new decorative motion without hiding content', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/demo/azura');
  await expect(page.locator('.theme-microfield i').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.theme-atmosphere-item').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.invitation-hero-copy h1')).toBeVisible();
  await page.getByRole('button', { name: 'Buka Undangan' }).click();
  await expect(page.locator('#acara')).toBeVisible();
});

test('all populated invitation sections have independent looping motifs for every theme', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
    await page.goto('/demo/' + theme);
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const sections = page.locator('.invitation-open-content .invitation-section');
    const overlays = page.locator('.invitation-open-content .theme-atmosphere--section');
    const count = await sections.count();
    expect(count).toBeGreaterThanOrEqual(4);
    await expect(overlays).toHaveCount(count);
    for (let index = 0; index < count; index++) {
      const section = sections.nth(index);
      const overlay = section.locator(':scope > .theme-atmosphere--section');
      await expect(overlay).toHaveCount(1);
      await expect(overlay).toHaveAttribute('aria-hidden', 'true');
      await expect(overlay).toHaveCSS('pointer-events', 'none');
      const chapter = (await section.getAttribute('id')) ?? 'penutup';
      await expect(overlay).toHaveAttribute('data-chapter', chapter);
      if (theme === 'botanical') {
        await expect(overlay.locator('.garden-object')).toHaveCount(6);
        await expect(overlay.locator('.garden-leaf').first()).toHaveCSS('animation-name', 'BotanicalLeafSway');
        continue;
      }
      const motifs = overlay.locator('.theme-atmosphere-item');
      await expect(motifs).toHaveCount(16);
      await expect(motifs.first()).not.toHaveCSS('animation-name', 'none');
      await expect(motifs.nth(9)).toHaveCSS('display', 'none');
    }
    await expect(page.locator('.experience-nav')).toBeVisible();
  }
});

test('Ivory Studio closing heading and couple names align centrally on mobile and desktop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/demo/ivory-studio');
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    const footer = page.locator('.experience-footer');
    const heading = footer.locator(':scope > h2');
    const couple = footer.locator(':scope > strong');
    await expect(footer).toHaveCSS('display', 'flex');
    await expect(heading).toHaveCSS('text-align', 'center');
    await expect(couple).toHaveCSS('text-align', 'center');
  }
});

test('floating invitation navbar tracks scrolled sections without a stale tap trail', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/demo/botanical');
  await page.getByRole('button', { name: 'Buka Undangan' }).click();
  const nav = page.locator('.experience-nav');
  const couple = nav.locator('a[href="#mempelai"]');
  const ceremony = nav.locator('a[href="#acara"]');
  await couple.click();
  await expect(couple).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)');
  await page.locator('#mempelai').evaluate((node) => node.scrollIntoView({ behavior: 'instant', block: 'start' }));
  await expect(couple).toHaveAttribute('aria-current', 'location');
  await page.locator('#acara').evaluate((node) => node.scrollIntoView({ behavior: 'instant', block: 'start' }));
  await expect(ceremony).toHaveAttribute('aria-current', 'location');
  await expect(couple).not.toHaveAttribute('aria-current', 'location');
  await expect(nav.locator('a[aria-current="location"]')).toHaveCount(1);
});

test('landing hero actions stay on the same line on narrow mobile screens', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 760 });
    await page.goto('/');
    // Next.js streams catalog data; an attached hero may still live in a hidden
    // Suspense staging tree while the visible page is showing its loading state.
    await expect(page.locator('.mumix-hero-cta')).toBeVisible();
    await expect(page.locator('.mumix-hero-secondary')).toBeVisible();
    const rects = await page.locator('.mumix-hero-actions').evaluate((element) => {
      const primary = element.querySelector('.mumix-hero-cta')?.getBoundingClientRect();
      const secondary = element.querySelector('.mumix-hero-secondary')?.getBoundingClientRect();
      if (!primary || !secondary) throw new Error('Both hero actions must be present');
      return {
        primaryCenter: primary.y + primary.height / 2,
        secondaryCenter: secondary.y + secondary.height / 2,
        primaryRight: primary.right, secondaryLeft: secondary.left, secondaryRight: secondary.right,
        viewportWidth: window.innerWidth,
      };
    });
    expect(Math.abs(rects.primaryCenter - rects.secondaryCenter)).toBeLessThan(3);
    expect(rects.secondaryLeft).toBeGreaterThan(rects.primaryRight);
    expect(rects.secondaryRight).toBeLessThanOrEqual(rects.viewportWidth - 5);
  }
});

test('event heading, countdown and details are centered in theme demos', async ({ page }) => {
  await page.goto('/demo/botanical');
  await page.getByRole('button', { name: 'Buka Undangan' }).click();
  const eventSection = page.locator('#acara');
  await expect(eventSection.getByRole('heading', { name: 'Acara Pernikahan' })).toBeVisible();
  await expect(eventSection).toHaveCSS('text-align', 'center');
  const countdown = eventSection.locator('.invitation-countdown');
  await expect(countdown).toHaveAttribute('aria-label', 'Hitung mundur acara utama');
  await expect(countdown).toHaveCSS('justify-content', 'center');
  await expect(eventSection.getByText('Taman Laras')).toBeVisible();
});

test('mobile navigation and collection filters use the shared cart', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const bottom = page.getByRole('navigation', { name: 'Navigasi bawah' });
  await expect(bottom.getByRole('link')).toHaveText(['Beranda', 'Koleksi', 'Masuk']);
  await expect(page.getByRole('button', { name: 'Menu lainnya' })).toHaveCount(0);
  await bottom.getByRole('link', { name: 'Koleksi' }).click();
  await expect(page.getByRole('article')).toHaveCount(6);
  await page.getByRole('button', { name: 'Adat Nusantara 1' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.getByRole('button', { name: 'Masukkan keranjang' }).click();
  await page.getByRole('searchbox', { name: 'Cari desain undangan' }).fill('azura');
  await expect(page.getByText('Tidak ada desain yang cocok.')).toBeVisible();
  await page.getByRole('button', { name: 'Semua 1' }).click();
  await page.getByRole('link', { name: 'Lihat demo Azura' }).click();
  await expect(page.getByRole('heading', { name: 'Laras & Bima' })).toBeVisible();
  await page.getByRole('link', { name: 'Kembali ke koleksi' }).click();
  await page.getByRole('link', { name: 'Keranjang (1)' }).click();
  await page.getByRole('button', { name: 'Hapus Puspa Jawa' }).click();
  await expect(page.getByRole('link', { name: 'Keranjang', exact: true })).toBeVisible();
});

test('entire theme card opens demo without changing add-to-cart behavior', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/collections');

  const botanical = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Botanical' }) });
  const demo = botanical.getByRole('link', { name: 'Lihat demo Botanical' });
  await expect(demo).toHaveCount(1);
  await expect(demo).toHaveAttribute('href', '/demo/botanical');

  // The full-card demo link intentionally overlays its details. Send a real
  // pointer click at the description rather than locator.click() on the covered text.
  const description = botanical.getByText('Hijau lembut dan tipografi klasik untuk suasana taman.');
  await description.scrollIntoViewIfNeeded();
  const descriptionBox = await description.boundingBox();
  if (!descriptionBox) throw new Error('Botanical description is not visible');
  await page.mouse.click(descriptionBox.x + descriptionBox.width / 2, descriptionBox.y + descriptionBox.height / 2);
  await expect(page).toHaveURL(/\/demo\/botanical$/);
  await page.getByRole('link', { name: 'Kembali ke koleksi' }).click();

  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Botanical' }) });
  await card.getByRole('button', { name: 'Masukkan keranjang' }).click();
  await expect(page).toHaveURL(/\/collections$/);
  await expect(card.getByText('Sudah di keranjang', { exact: false })).toBeVisible();

  // The price region also navigates through the stretched semantic link.
  await card.locator('.mumix-price').scrollIntoViewIfNeeded();
  const priceBox = await card.locator('.mumix-price').boundingBox();
  if (!priceBox) throw new Error('Botanical price is not visible');
  await page.mouse.click(priceBox.x + priceBox.width / 2, priceBox.y + priceBox.height / 2);
  await expect(page).toHaveURL(/\/demo\/botanical$/);
});

test('swiping collections changes categories in both directions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/collections');
  const grid = page.locator('.mumix-catalog-grid');
  const swipe = (startX: number, endX: number) => grid.evaluate((node, coordinates) => {
    const start = new Event('touchstart', { bubbles: true });
    Object.defineProperty(start, 'touches', {
      value: [{ clientX: coordinates.startX, clientY: 250 }],
    });
    node.dispatchEvent(start);
    const end = new Event('touchend', { bubbles: true });
    Object.defineProperty(end, 'changedTouches', {
      value: [{ clientX: coordinates.endX, clientY: 250 }],
    });
    Object.defineProperty(end, 'touches', { value: [] });
    node.dispatchEvent(end);
  }, { startX, endX });

  await expect(page.getByRole('article')).toHaveCount(6);
  await swipe(300, 100);
  await expect(page.getByRole('button', { name: 'Floral 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('article')).toHaveCount(2);

  await swipe(100, 300);
  await expect(page.getByRole('button', { name: 'Semua 6' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('article')).toHaveCount(6);
});


test('mobile bottom nav stays above swiping collections and remains tappable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/collections');

  const bottom = page.getByRole('navigation', { name: 'Navigasi bawah' });
  await expect(bottom).toHaveCSS('z-index', '50');
  await expect(bottom).toHaveCSS('view-transition-name', 'none');

  await page.locator('.mumix-catalog-grid').evaluate((node) => {
    const begin = new Event('touchstart', { bubbles: true });
    Object.defineProperty(begin, 'touches', {
      value: [{ clientX: 300, clientY: 250 }],
    });
    node.dispatchEvent(begin);
    const end = new Event('touchend', { bubbles: true });
    Object.defineProperty(end, 'changedTouches', {
      value: [{ clientX: 100, clientY: 250 }],
    });
    Object.defineProperty(end, 'touches', { value: [] });
    node.dispatchEvent(end);
  });

  await expect(page.getByRole('button', { name: 'Floral 2' })).toHaveAttribute('aria-pressed', 'true');
  await bottom.getByRole('link', { name: 'Beranda' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('rapid reverse collection swipes cancel the pending category without sticking', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/collections');

  const swipe = (startX: number, endX: number) => page.locator('.mumix-catalog-grid').evaluate((node, points) => {
    const begin = new Event('touchstart', { bubbles: true });
    Object.defineProperty(begin, 'touches', { value: [{ clientX: points.startX, clientY: 250 }] });
    node.dispatchEvent(begin);
    const end = new Event('touchend', { bubbles: true });
    Object.defineProperty(end, 'touches', { value: [] });
    Object.defineProperty(end, 'changedTouches', { value: [{ clientX: points.endX, clientY: 250 }] });
    node.dispatchEvent(end);
  }, { startX, endX });

  await swipe(300, 100);
  await swipe(100, 300);
  await expect(page.getByRole('button', { name: 'Semua 6' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('article')).toHaveCount(6);

  await swipe(300, 100);
  await swipe(300, 100);
  await expect(page.getByRole('button', { name: 'Klasik 1' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('article')).toHaveCount(1);
});

test('initial mobile collection swipe keeps logo and cart header stable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/collections');

  const header = page.locator('.mumix-store-navigation');
  const brand = header.getByRole('link', { name: 'Mumix Wedding' });
  const cart = header.getByRole('link', { name: 'Keranjang', exact: true });
  await expect(header).toHaveCSS('view-transition-name', 'none');
  await expect(brand).toBeVisible();
  await expect(cart).toBeVisible();

  const before = await header.boundingBox();
  const beforeBrand = await brand.boundingBox();
  const beforeCart = await cart.boundingBox();

  // Check every animation frame: comparing only before/after misses a transient jump.
  const movement = await page.locator('.mumix-catalog-grid').evaluate(async (node) => {
    const header = document.querySelector<HTMLElement>('.mumix-store-navigation');
    const brand = header?.querySelector<HTMLElement>('.mumix-brand');
    const cart = header?.querySelector<HTMLElement>('.mumix-mobile-header');
    if (!header || !brand || !cart) throw new Error('Mobile navigation not found');
    const start = {
      header: header.getBoundingClientRect().top,
      brand: brand.getBoundingClientRect().top,
      cart: cart.getBoundingClientRect().top,
    };
    const max = { header: 0, brand: 0, cart: 0 };
    const begin = new Event('touchstart', { bubbles: true });
    Object.defineProperty(begin, 'touches', {
      value: [{ clientX: 300, clientY: 250 }],
    });
    node.dispatchEvent(begin);
    const end = new Event('touchend', { bubbles: true });
    Object.defineProperty(end, 'changedTouches', {
      value: [{ clientX: 100, clientY: 250 }],
    });
    Object.defineProperty(end, 'touches', { value: [] });
    node.dispatchEvent(end);
    for (let frame = 0; frame < 24; frame++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      max.header = Math.max(max.header, Math.abs(header.getBoundingClientRect().top - start.header));
      max.brand = Math.max(max.brand, Math.abs(brand.getBoundingClientRect().top - start.brand));
      max.cart = Math.max(max.cart, Math.abs(cart.getBoundingClientRect().top - start.cart));
    }
    return max;
  });
  expect(movement.header).toBeLessThan(1);
  expect(movement.brand).toBeLessThan(1);
  expect(movement.cart).toBeLessThan(1);

  await expect(page.getByRole('button', { name: 'Floral 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(brand).toBeVisible();
  await expect(cart).toBeVisible();
  await expect.poll(() => page.locator('.mumix-catalog-grid').evaluate(
    (grid) => grid.getAnimations({ subtree: false }).length,
  )).toBe(0);

  const after = await header.boundingBox();
  const afterBrand = await brand.boundingBox();
  const afterCart = await cart.boundingBox();
  expect(before && after && Math.abs(before.y - after.y)).toBeLessThan(1);
  expect(beforeBrand && afterBrand && Math.abs(beforeBrand.x - afterBrand.x)).toBeLessThan(1);
  expect(beforeCart && afterCart && Math.abs(beforeCart.x - afterCart.x)).toBeLessThan(1);
});

test('public storefront remains usable with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.mumix-hero h1')).toBeVisible();
  await expect(page.locator('.mumix-hero h1')).toHaveCSS('animation-duration', '0s');
  await page.getByRole('link', { name: 'Pilih desain' }).click();
  await expect(page.getByRole('article')).toHaveCount(6);
  await page.getByRole('button', { name: 'Floral 2' }).click();
  await expect(page.getByRole('article')).toHaveCount(2);
  await page.getByRole('searchbox', { name: 'Cari desain undangan' }).fill('velvet');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Lihat demo Velvet Rose' })).toBeVisible();
});

test('Admin assigns two orders, customer publishes, guests respond, and Admin expires', async ({ page: admin, browser, baseURL }) => {
  const adminEmail = process.env.E2E_ADMIN_EMAIL;
  const adminPassword = process.env.E2E_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) throw new Error('Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD for a seeded admin.');
  const suffix = randomUUID().slice(0, 12);
  const email = `customer-${suffix}@example.com`;
  const password = `Pelanggan-${suffix}-E2E`;
  const slug = `rika-dimas-${suffix}`;
  const customerContext = await browser.newContext({ baseURL });
  const guestContext = await browser.newContext({ baseURL });
  const customer = await customerContext.newPage();
  const guest = await guestContext.newPage();

  try {
    await login(admin, '/admin/login', adminEmail, adminPassword);
    await expect(admin.locator('.mumix-dashboard-reveal')).toBeVisible();
    await admin.getByRole('link', { name: 'Data Pelanggan', exact: true }).click();
    await admin.getByLabel('Email pelanggan').fill(email);
    await admin.getByRole('button', { name: 'Buat Pelanggan' }).click();
    await expect(admin.getByText('Pelanggan dibuat. Email pengaturan kata sandi masuk antrean.', { exact: true })).toBeVisible();
    await expect(admin.getByRole('region', { name: 'Kata sandi sementara' })).toHaveCount(0);

    await admin.getByRole('link', { name: 'Penetapan Tema', exact: true }).click();
    const pending = admin.getByRole('region', { name: 'Menunggu publikasi' });
    const customerField = admin.getByLabel('Pelanggan', { exact: true });
    for (const theme of ['Botanical', 'Nocturne']) {
      await customerField.selectOption({ label: email });
      await admin.getByLabel('Tema', { exact: true }).selectOption({ label: theme });
      await admin.getByRole('button', { name: 'Tetapkan Tema' }).click();
      await expect(pending.getByRole('listitem').filter({ hasText: email }).filter({ hasText: theme })).toBeVisible();
    }

    await guest.goto('/admin');
    await expect(guest).toHaveURL(/\/admin\/login$/);
    await setInitialPassword(customer, email, password);
    await expect(customer.getByRole('link', { name: 'Lupa kata sandi?' })).toBeVisible();
    await login(customer, '/dashboard/login', email, password);
    await expect(customer.locator('.mumix-dashboard-reveal')).toBeVisible();
    const accountViewport = customer.viewportSize();
    await customer.emulateMedia({ reducedMotion: 'reduce' });
    const customerAvatar = customer.getByLabel('Buka menu akun', { exact: true });
    const customerMenu = customer.locator('.mumix-dashboard-account-popover');
    for (const width of [320, 390, 430, 1280]) {
      await customer.setViewportSize({ width, height: 844 });
      await expect(customerAvatar).toBeVisible();
      await customerAvatar.click();
      await expect(customerMenu.getByText('Pelanggan', { exact: true })).toBeVisible();
      await expect(customerMenu.getByText(email, { exact: true })).toBeVisible();
      await expect(customerMenu.getByRole('button', { name: 'Keluar' })).toBeVisible();
      await expectCompactAccountMenu(customer);
      await customer.keyboard.press('Escape');
      await expect(customerMenu).toBeHidden();
      await expect(customerAvatar).toBeFocused();
    }
    // Signed-in account password changes retain the same dashboard header as every other product.
    await customer.getByLabel('Buka menu akun', { exact: true }).click();
    await customer.getByRole('link', { name: 'Ganti kata sandi', exact: true }).click();
    await expect(customer).toHaveURL(/\/dashboard\/change-password$/);
    const passwordCard = customer.locator('.mumix-shared-dashboard .mumix-auth-card');
    const passwordHeader = customer.locator('.mumix-dashboard-bar');
    for (const width of [320, 390, 768, 1440]) {
      await customer.setViewportSize({ width, height: 844 });
      await expect(passwordHeader).toBeVisible();
      await expect.poll(() => passwordHeader.evaluate(el => el.getBoundingClientRect().top)).toBe(0);
      await expect(customer.getByLabel('Buka menu akun', { exact: true })).toBeVisible();
      await expect(passwordCard).toBeVisible();
      await expect(passwordCard.getByRole('button', { name: 'Simpan kata sandi', exact: true })).toBeVisible();
      await expect(passwordCard.getByRole('link', { name: 'Batal', exact: true })).toBeVisible();
      await expect(passwordCard.getByRole('button', { name: 'Keluar', exact: true })).toHaveCount(0);
      await expect(passwordCard.getByLabel('Kata sandi saat ini', { exact: true })).toBeVisible();
      expect(await customer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await customer.reload();
      await expect.poll(() => passwordHeader.evaluate(el => el.getBoundingClientRect().top)).toBe(0);
    }
    await passwordCard.getByRole('link', { name: 'Batal', exact: true }).click();
    await expect(customer).toHaveURL(/\/dashboard$/);
    if (accountViewport) await customer.setViewportSize(accountViewport);
    await customer.emulateMedia({ reducedMotion: null });
    await expect(customer.getByRole('link', { name: 'Buka Undangan' })).toHaveCount(2);
    const assigned = customer.getByRole('listitem').filter({ hasText: 'Botanical' });
    await assigned.getByRole('link', { name: 'Buka Undangan' }).click();
    await expect(customer).toHaveURL(/\/dashboard\/[a-f0-9-]{36}$/);
    await expect(customer.getByText('Draf', { exact: true })).toBeVisible();
    const editorUrl = customer.url();
    await expect(customer.getByRole('button', { name: 'Bagikan via WhatsApp' })).toHaveCount(0);
    const media = customer.getByRole('group', { name: 'Media Undangan' });
    await expect(media.getByRole('heading', { name: 'Mempelai Pria', exact: true })).toBeVisible();
    await expect(media.getByRole('heading', { name: 'Mempelai Wanita', exact: true })).toBeVisible();
    await expect(media.getByRole('progressbar', { name: 'Kuota foto' })).toHaveCount(1);
    await expect(media.getByText('0/13 foto · 0/1 video', { exact: true })).toHaveCount(1);
    await expect(media.getByText(/1 sampul, 2 foto mempelai/)).toHaveCount(1);
    const desktopViewport = customer.viewportSize();
    for (const width of [320, 390]) {
      await customer.setViewportSize({ width, height: 844 });
      expect(await customer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(media.getByLabel('Unggah Foto Sampul', { exact: true })).toBeEnabled();
    }
    if (desktopViewport) await customer.setViewportSize(desktopViewport);

    await customer.getByLabel('Unggah foto galeri', { exact: true }).setInputFiles('fixtures/photo.png');
    await expect(customer.getByText('1/13 foto · 0/1 video', { exact: true })).toBeVisible();
    await expect(customer.getByRole('button', { name: 'Lihat foto galeri 1' })).toBeVisible({ timeout: 120_000 });
    await customer.getByRole('button', { name: 'Lihat foto galeri 1' }).click();
    await expect(customer.getByRole('dialog', { name: 'Pratinjau foto' })).toBeVisible();
    await customer.getByRole('dialog', { name: 'Pratinjau foto' }).getByRole('button', { name: 'Tutup' }).click();
    const thumbnail = customer.getByRole('button', { name: 'Lihat foto galeri 1' }).locator('img');
    const previewPath = await thumbnail.getAttribute('src');
    expect(previewPath).toBeTruthy();
    expect((await guest.request.get(previewPath ?? '')).status()).toBe(401);
    await customer.getByLabel('Unggah video', { exact: true }).setInputFiles('fixtures/clip.mp4');
    await expect(customer.getByText('1/13 foto · 1/1 video', { exact: true })).toBeVisible();

    await customer.getByLabel('Alamat undangan (slug)').fill(slug);
    await customer.getByLabel('Nama mempelai perempuan').fill('Rika');
    await customer.getByLabel('Nama mempelai laki-laki').fill('Dimas');
    await customer.getByLabel('Nama ayah mempelai perempuan').fill('Bapak Rika');
    await customer.getByLabel('Nama ibu mempelai perempuan').fill('Ibu Rika');
    await customer.getByLabel('Urutan anak').first().fill('pertama');
    await customer.getByLabel('Nama ayah mempelai laki-laki').fill('Bapak Dimas');
    await customer.getByLabel('Nama ibu mempelai laki-laki').fill('Ibu Dimas');
    await customer.getByLabel('Urutan anak').last().fill('kedua');
    const event = customer.getByRole('group', { name: 'Acara utama' });
    await event.getByLabel('Nama acara').fill('Akad');
    await event.getByLabel('Tanggal').fill('2027-04-10');
    await event.getByLabel('Waktu (WIB)').fill('10:00');
    await event.getByLabel('Lokasi', { exact: true }).fill('Pendopo');
    await event.getByLabel('Alamat lokasi').fill('Jalan Melati 10');
    const mapsUrl = 'https://www.google.com/maps/search/?api=1&query=Bogor';
    await event.getByLabel('Link Google Maps (opsional)').fill(mapsUrl);
    const secondEvent = customer.getByRole('group', { name: 'Acara kedua (opsional)' });
    await secondEvent.getByLabel('Nama acara').fill('   ');
    await secondEvent.getByLabel('Alamat lokasi').fill('   ');
    const saveButton = customer.getByRole('button', { name: 'Simpan', exact: true });
    for (const width of [390, 1280]) {
      await customer.setViewportSize({ width, height: 844 });
      // Scroll to the save controls before submitting, not as a side effect of click.
      await saveButton.scrollIntoViewIfNeeded();
      const before = await customer.evaluate(() => window.scrollY);
      expect(before).toBeGreaterThan(100);
      await saveButton.click();
      const toast = customer.locator('body > .mumix-save-toast');
      await expect(toast).toContainText('Undangan tersimpan.');
      await expect(customer).toHaveURL(editorUrl);
      await expect(saveButton).toBeEnabled();
      await expect.poll(async () => Math.abs(await customer.evaluate(() => window.scrollY) - before)).toBeLessThan(50);
      const toastBox = await toast.boundingBox();
      expect(toastBox).not.toBeNull();
      expect(toastBox!.y).toBeGreaterThan(0);
      expect(toastBox!.y + toastBox!.height).toBeLessThan(844);
      expect(await toast.evaluate(element => {
        const rect = element.getBoundingClientRect();
        const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return !!top && element.contains(top);
      })).toBe(true);
      await toast.getByRole('button', { name: 'Tutup notifikasi' }).click();
      await expect(toast).toHaveCount(0);
    }
    if (desktopViewport) await customer.setViewportSize(desktopViewport);
    await guest.goto(`/${slug}`);
    await expect(guest.getByRole('heading', { name: 'Halaman tidak ditemukan' })).toBeVisible();

    await expect(async () => {
      await customer.getByRole('button', { name: 'Review', exact: true }).click();
      await expect(customer).toHaveURL(/\/review$/, { timeout: 3000 });
    }).toPass({ timeout: 120_000 });
    const reviewUrl = customer.url();
    for (const width of [390, 1280]) {
      await customer.setViewportSize({ width, height: 844 });
      await expect(customer.locator('.invitation-open-content')).toBeHidden();
      expect(await customer.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(await customer.locator('.invitation-hero').evaluate(node => node.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(843);
    }
    if (desktopViewport) await customer.setViewportSize(desktopViewport);
    await expect(customer.getByRole('heading', { name: 'Rika & Dimas' })).toBeVisible();
    await expect(customer.getByRole('heading', { name: 'Review Undangan' })).toHaveCount(0);
    await expect(customer.getByRole('button', { name: 'Bagikan via WhatsApp' })).toHaveCount(0);
    const controls = customer.getByRole('complementary', { name: 'Tindakan review' });
    await expect(controls).toHaveCSS('position', 'fixed');
    await expect.poll(async () => (await customer.locator('.invitation-hero').boundingBox())?.y).toBe(0);
    await controls.getByText('Tindakan', { exact: true }).click();
    await expect(controls.getByRole('button', { name: 'Publikasikan' })).toBeHidden();
    await controls.getByText('Tindakan', { exact: true }).click();
    await controls.getByRole('link', { name: 'Kembali Edit' }).click();
    await expect(customer.getByLabel('Alamat undangan (slug)')).toBeEditable();
    await expect(customer.getByLabel('Alamat undangan (slug)')).toHaveValue(slug);
    await secondEvent.getByLabel('Nama acara').fill('Resepsi tambahan');
    await customer.getByRole('button', { name: 'Review', exact: true }).click();
    await expect(customer.getByRole('alert').filter({ hasText: 'Lengkapi detail acara 2.' })).toBeVisible();
    await secondEvent.getByRole('button', { name: 'Kosongkan acara kedua' }).click();
    await expect(secondEvent.getByLabel('Nama acara')).toHaveValue('');
    await customer.getByRole('button', { name: 'Review', exact: true }).click();
    await expect(customer).toHaveURL(reviewUrl);
    await guest.goto(reviewUrl);
    await expect(guest).toHaveURL(/\/dashboard\/login/);
    await expect(guest.getByRole('heading', { name: 'Rika & Dimas' })).toHaveCount(0);
    await customer.getByRole('complementary', { name: 'Tindakan review' }).getByRole('button', { name: 'Publikasikan', exact: true }).click();
    const publish = customer.getByRole('dialog', { name: 'Konfirmasi tindakan' });
    await publish.getByRole('button', { name: 'Batal' }).click();
    await expect(publish).toBeHidden();
    await customer.getByRole('complementary', { name: 'Tindakan review' }).getByRole('button', { name: 'Publikasikan', exact: true }).click();
    await publish.getByRole('button', { name: 'Publikasikan' }).click();
    await expect(customer.getByText('Undangan sudah LIVE.', { exact: true })).toBeVisible();
    await expect(customer.getByLabel('Alamat undangan (slug)')).toHaveValue(slug);
    await expect(customer.getByLabel('Alamat undangan (slug)')).not.toBeEditable();
    await expect(customer.getByLabel('Alamat undangan (slug)')).toHaveAttribute('readonly', '');
    await customer.getByRole('button', { name: 'Bagikan via WhatsApp' }).click();
    const share = customer.getByRole('dialog', { name: 'Bagikan via WhatsApp' });
    await expect(share).toBeVisible();
    await expect(share.getByRole('button', { name: 'Lanjutkan ke WhatsApp' })).toBeDisabled();
    await share.getByLabel('Nama tamu').fill('  ');
    await expect(share.getByRole('button', { name: 'Lanjutkan ke WhatsApp' })).toBeDisabled();
    await share.getByLabel('Nama tamu').fill('Kak Nara & keluarga');
    const whatsapp = share.getByRole('link', { name: 'Lanjutkan ke WhatsApp' });
    const shareUrl = new URL((await whatsapp.getAttribute('href')) ?? '');
    expect(shareUrl.origin).toBe('https://wa.me');
    const personalized = new URL(`/${slug}`, customer.url());
    personalized.searchParams.set('to', 'Kak Nara & keluarga');
    expect(shareUrl.searchParams.get('text')).toContain(personalized.toString());
    expect(shareUrl.searchParams.get('text')).toContain('Rika & Dimas');
    await expect(whatsapp).toHaveAttribute('target', '_blank');
    await share.getByRole('button', { name: 'Batal' }).click();
    await expect(share).toBeHidden();
    await guest.goto(personalized.toString());
    await expect(guest.getByText('Kak Nara & keluarga', { exact: true })).toBeVisible();
    await expect(customer.getByRole('button', { name: /Review|Publikasikan|Simpan/ })).toHaveCount(0);

    await admin.bringToFront();
    await admin.getByRole('link', { name: 'Pantau Undangan', exact: true }).click();
    await expect(pending.getByRole('listitem').filter({ hasText: email }).filter({ hasText: 'Botanical' })).toHaveCount(0);
    await expect(pending.getByRole('listitem').filter({ hasText: email }).filter({ hasText: 'Nocturne' })).toBeVisible();
    const monitor = admin.getByRole('region', { name: 'Pantau undangan' }).getByRole('listitem')
      .filter({ hasText: email }).filter({ hasText: 'Botanical' });
    await expect(monitor.getByText('Tayang', { exact: true })).toBeVisible();
    await expect(monitor.getByText('Tanggal & jam LIVE', { exact: true })).toBeVisible();
    await expect(monitor.locator('time').first()).toContainText('WIB');
    await expect(monitor.locator('.mumix-monitor-period--safe')).toHaveText(/\d+ hari lagi/);

    await guest.goto(`/${slug}`);
    await expect(guest.getByText('Tamu Undangan', { exact: true })).toBeVisible();
    await guest.goto(`/${slug}?to=Kak+Nara`);
    // Simulasikan state media untuk menguji lifecycle scroll secara deterministik
    // meskipun runner Chromium tidak mendukung codec dari fixture MP4.
    await guest.addInitScript(() => {
      const playing = new WeakMap<HTMLMediaElement, boolean>();
      Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
        configurable: true,
        get: function (this: HTMLMediaElement) { return !playing.get(this); },
      });
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        this.dataset.playAttempts = String(Number(this.dataset.playAttempts ?? 0) + 1);
        playing.set(this, true);
        return Promise.resolve();
      };
      HTMLMediaElement.prototype.pause = function (this: HTMLMediaElement) {
        this.dataset.pauseAttempts = String(Number(this.dataset.pauseAttempts ?? 0) + 1);
        playing.set(this, false);
      };
    });
    await guest.reload();
    await expect(guest.getByRole('heading', { name: 'Rika & Dimas' })).toBeVisible();
    await expect(guest.getByText('Kak Nara', { exact: true })).toBeVisible();
    const guestViewport = guest.viewportSize();
    for (const width of [390, 1280]) {
      await guest.setViewportSize({ width, height: 844 });
      await expect(guest.locator('.invitation-open-content')).toBeHidden();
      expect(await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expect.poll(() => guest.locator('.invitation-hero').evaluate(node => {
        const rect = node.getBoundingClientRect();
        const panel = node.closest('.invitation-column')?.getBoundingClientRect();
        const main = node.closest('main')?.getBoundingClientRect();
        return !!panel && !!main && Math.abs(rect.top) <= 1 &&
          rect.bottom >= window.innerHeight - 1 &&
          Math.abs(main.bottom - rect.bottom) <= 1 &&
          Math.abs(rect.left - panel.left) <= 1 && Math.abs(rect.right - panel.right) <= 1;
      })).toBe(true);
      const photo = guest.locator('.invitation-desktop-photo');
      if (width > 768) {
        await expect(photo).toHaveCSS('position', 'fixed');
        await expect.poll(() => photo.evaluate(node => {
          const rect = node.getBoundingClientRect();
          const panel = document.querySelector('.invitation-column')?.getBoundingClientRect();
          return !!panel && Math.abs(rect.top) <= 1 && Math.abs(rect.bottom - window.innerHeight) <= 1 &&
            Math.abs(rect.right - panel.left) <= 1;
        })).toBe(true);
      } else {
        await expect(photo).toBeHidden();
      }
    }
    if (guestViewport) await guest.setViewportSize(guestViewport);
    await guest.getByRole('button', { name: 'Buka Undangan' }).click();
    await expect(guest.getByRole('link', { name: 'Buka Google Maps', exact: true })).toHaveAttribute('href', mapsUrl);
    await expect(guest.getByRole('link', { name: 'Buka Google Maps', exact: true })).toHaveAttribute('target', '_blank');
    // Gallery alt text comes from ThemePresentation.labels in PostgreSQL.
    // Select the actual gallery image instead of assuming a hardcoded label.
    const galleryImage = guest.locator('.experience-gallery img').first();
    await expect(galleryImage).toBeVisible();
    await expect(galleryImage).toHaveAttribute('alt', /\S/);
    const gallery = await galleryImage.getAttribute('src');
    const video = await guest.locator('video').getAttribute('src');
    expect((await guest.request.get(gallery ?? '')).status()).toBe(200);
    await expect.poll(async () => (await guest.request.get(video ?? '', { headers: { range: 'bytes=0-31' } })).status(), { timeout: 120_000 }).toBe(206);
    // Viewport-driven video starts muted and pauses after another section takes focus.
    const player = guest.locator('.experience-gallery-video video');
    await expect(player).toHaveAttribute('muted', '');
    await player.scrollIntoViewIfNeeded();
    await expect.poll(() => player.evaluate(element => Number((element as HTMLVideoElement).dataset.playAttempts ?? 0))).toBeGreaterThan(0);
    const pausedBefore = await player.evaluate(element => Number((element as HTMLVideoElement).dataset.pauseAttempts ?? 0));
    await guest.locator('#mempelai').scrollIntoViewIfNeeded();
    await expect.poll(() => player.evaluate(element => Number((element as HTMLVideoElement).dataset.pauseAttempts ?? 0))).toBeGreaterThan(pausedBefore);

    // The floating nav link also has aria-label='Ucapan'; target the form textbox.
    const wishMessage = guest.getByRole('textbox', { name: 'Ucapan', exact: true });
    await expect(wishMessage).toHaveCSS('resize', 'none');
    await expect(wishMessage).toHaveCSS('max-width', '100%');
    await wishMessage.fill('Selamat berbahagia!');
    await guest.getByRole('button', { name: 'Kirim Ucapan' }).click();
    await expect(guest.getByText('Selamat berbahagia!', { exact: true })).toBeVisible();
    await guest.getByLabel('Jumlah tamu jika hadir').fill('2');
    await guest.getByRole('button', { name: 'Kirim RSVP' }).click();
    await expect(guest.getByText(/RSVP tidak hadir/)).toHaveCount(0);
    const wish = guest.getByRole('listitem').filter({ hasText: 'Selamat berbahagia!' });
    await expect(wish.locator('time')).toHaveText(/^\d{1,2} [A-Za-z]+ \d{4} · \d{2}:\d{2} WIB$/);
    await customer.goto(editorUrl);
    await expect(customer.getByText('Selamat berbahagia!', { exact: true })).toBeVisible();
    await expect(customer.getByText('Hadir · 2 tamu', { exact: true })).toBeVisible();

    await expect(customer.getByLabel('Unggah Foto Sampul', { exact: true })).toHaveCount(0);
    await expect(customer.getByRole('button', { name: 'Review' })).toHaveCount(0);
    await customer.goto(reviewUrl);
    await expect(customer.getByRole('button', { name: 'Publikasikan' })).toHaveCount(0);
    await customer.goto(editorUrl);

    await monitor.getByRole('button', { name: 'Manual Expire' }).click();
    await admin.getByRole('dialog', { name: 'Konfirmasi tindakan' }).getByRole('button', { name: 'Manual Expire' }).click();
    await expect(monitor.getByText('Kedaluwarsa', { exact: true })).toBeVisible();
    await expect(monitor.locator('.mumix-monitor-period--ended')).toHaveText('Masa berakhir');
    await expect(monitor.getByText('Dinonaktifkan', { exact: true })).toBeVisible();
    await expect(monitor.getByRole('button', { name: 'Manual Expire' })).toHaveCount(0);
    const expired = await guest.goto(`/${slug}?to=Kak+Nara`);
    expect(expired?.status()).toBe(410);
    await expect(guest.getByRole('heading', { name: 'Undangan Kedaluwarsa' })).toBeVisible();
    await expect(guest.getByRole('button', { name: /Kirim Ucapan|Kirim RSVP/ })).toHaveCount(0);
    expect((await guest.request.get(gallery ?? '')).status()).toBe(410);
    await customer.goto('/dashboard?panel=riwayat');
    await expect(customer.getByRole('button', { name: 'Bagikan via WhatsApp' })).toHaveCount(0);
    const historyCard = customer.getByRole('listitem').filter({ hasText: 'Botanical' });
    await historyCard.getByRole('link', { name: 'Lihat Riwayat' }).click();
    await expect(customer).toHaveURL(/\/dashboard\/[a-f0-9-]{36}$/);
    await expect(customer.getByRole('heading', { name: 'Ringkasan Undangan' })).toBeVisible();
    await expect(customer.getByText('Rika & Dimas', { exact: true })).toBeVisible();
    await expect(customer.getByRole('region', { name: 'RSVP Tamu' }).locator('.mumix-history-total')).toHaveText('1');
    await expect(customer.getByRole('region', { name: 'Ucapan Tamu' }).locator('.mumix-history-total')).toHaveText('1');
    await expect(customer.getByRole('button', { name: /Simpan|Publish|Unggah Media/ })).toHaveCount(0);

    await expect(customer.getByRole('link', { name: /Lihat detail RSVP|Lihat detail Ucapan/ })).toHaveCount(0);
    await expect(customer.locator('.mumix-history-pagination')).toHaveCount(0);
    await customer.getByRole('link', { name: 'Ucapan Tamu (1)' }).click();
    await expect(customer).toHaveURL(/tab=ucapan/);
    await expect(customer.getByText('Selamat berbahagia!', { exact: true })).toBeVisible();
    await expect(customer.getByRole('link', { name: 'Ucapan Tamu (1)' })).toHaveAttribute('aria-current', 'page');
    await expect(customer.locator('.mumix-history-pagination')).toHaveCount(0);

    await customer.getByRole('link', { name: 'RSVP Tamu (1)' }).click();
    await expect(customer.getByRole('link', { name: 'RSVP Tamu (1)' })).toHaveAttribute('aria-current', 'page');
    await expect(customer.getByText('Hadir · 2 tamu', { exact: true })).toBeVisible();
    await expect(customer.getByText('Selamat berbahagia!', { exact: true })).toHaveCount(0);
    await expect(customer.locator('.mumix-history-pagination')).toHaveCount(0);
  } finally {
    await customerContext.close();
    await guestContext.close();
  }
});

test('Velvet Rose cover lettering stays readable on phone and desktop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/demo/velvet-rose');
    const cover = page.locator('.invitation-hero-copy');
    await expect(page.locator('.invitation-hero-demo-photo')).toBeVisible();
    for (const text of [cover, cover.locator('h1'), cover.locator('h1 span'), cover.locator('.eyebrow'), cover.locator('.recipient')]) {
      await expect(text).toHaveCSS('color', 'rgb(255, 250, 242)');
      await expect(text).not.toHaveCSS('text-shadow', 'none');
    }
    await page.getByRole('button', { name: 'Buka Undangan' }).click();
    await expect(cover.locator('h1')).toBeVisible();
  }
});

test('invitation nav smooth-scrolls to clicked chapters with animated active labels', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo/velvet-rose');
  await page.getByRole('button', { name: 'Buka Undangan' }).click();
  const ceremony = page.locator('.experience-nav a[href="#acara"]');
  await expect(ceremony).toHaveCSS('transition-property', /gap, padding/);
  await expect(ceremony.locator('.experience-nav-label')).toHaveCSS('transition-property', /max-width/);

  // Record the actual scrollIntoView mode used by the anchor click.
  await page.evaluate(() => {
    const scrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) {
      if (this.id === 'acara' || this.id === 'mempelai') {
        document.documentElement.dataset.invitationScrollMode =
          typeof options === 'object' ? String(options.behavior) : 'auto';
      }
      return scrollIntoView.call(this, options);
    };
  });
  await ceremony.click();
  await expect(page).toHaveURL(/#acara$/);
  await expect(page.locator('html')).toHaveAttribute('data-invitation-scroll-mode', 'smooth');
  await expect(ceremony).toHaveAttribute('aria-current', 'location');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const couple = page.locator('.experience-nav a[href="#mempelai"]');
  await couple.click();
  await expect(page).toHaveURL(/#mempelai$/);
  await expect(page.locator('html')).toHaveAttribute('data-invitation-scroll-mode', 'instant');
});


test('guest wish textarea cannot be resized in all six demos on mobile and desktop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
      await page.goto('/demo/' + theme);
      await page.getByRole('button', { name: 'Buka Undangan' }).click();
      const field = page.locator('textarea.guest-wish-message');
      await expect(field).toBeVisible();
      await expect(field).toHaveCSS('resize', 'none');
      await expect(field).toHaveCSS('max-width', '100%');
      const fits = await field.evaluate(element => {
        const label = element.closest('label');
        return Boolean(label && element.getBoundingClientRect().width <= label.getBoundingClientRect().width + 1);
      });
      expect(fits).toBe(true);
      await field.fill('Selamat berbahagia!');
      await expect(field).toHaveValue('Selamat berbahagia!');
    }
  }
});


test('admin password change uses shared auth card', async ({page}) => {
  const email=process.env.E2E_ADMIN_EMAIL,password=process.env.E2E_ADMIN_PASSWORD;
  test.skip(!email||!password,'Seeded admin required');
  await login(page,'/admin/login',email!,password!);
  await page.goto('/admin/change-password');
  const card=page.locator('.mumix-wedding-auth .mumix-auth-card');
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading',{name:'Ganti kata sandi'})).toBeVisible();
  for(const label of ['Kata sandi saat ini','Kata sandi baru','Ulangi kata sandi']) await expect(card.getByLabel(label,{exact:true})).toBeVisible();
  await expect(card.getByRole('button',{name:'Simpan kata sandi',exact:true})).toBeVisible();
  await expect(card.getByRole('button',{name:'Keluar',exact:true})).toHaveCount(0);
  await expect(card.getByRole('link',{name:'Batal'})).toHaveAttribute('href','/admin');
  await card.getByRole('link',{name:'Batal'}).click();
  await expect(page).toHaveURL(/\/admin$/);
});

test('sesi Wedding admin dan pelanggan tetap terpisah dalam satu browser', async ({ page: admin }) => {
  const adminEmail = process.env.E2E_ADMIN_EMAIL;
  const adminPassword = process.env.E2E_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) throw new Error('Fixture admin Wedding wajib disediakan.');
  const email = `session-${randomUUID()}@example.com`;
  const password = `Pelanggan-${randomUUID()}`;
  await login(admin, '/admin/login', adminEmail, adminPassword);
  await admin.getByRole('link', { name: 'Data Pelanggan', exact: true }).click();
  await admin.getByLabel('Email pelanggan').fill(email);
  await admin.getByRole('button', { name: 'Buat Pelanggan' }).click();
  await expect(admin.getByText('Pelanggan dibuat. Email pengaturan kata sandi masuk antrean.', { exact: true })).toBeVisible();

  const customer = await admin.context().newPage();
  try {
    await setInitialPassword(customer, email, password);
    await login(customer, '/dashboard/login', email, password);
    for (const name of ['__Host-wedding-admin-session', '__Host-wedding-customer-session']) {
      expect((await admin.context().cookies()).find(c => c.name === name))
        .toMatchObject({ secure: true, httpOnly: true, path: '/' });
    }
    await customer.getByLabel('Buka menu akun', { exact: true }).click();
    await customer.getByRole('button', { name: 'Keluar', exact: true }).click();
    await expect(customer).toHaveURL(/\/$/);
    await admin.reload();
    await expect(admin).toHaveURL(/\/admin(?:\?|$)/);
    await login(customer, '/dashboard/login', email, password);
    await admin.getByLabel('Buka menu akun', { exact: true }).click();
    await admin.getByRole('button', { name: 'Keluar', exact: true }).click();
    await expect(admin).toHaveURL(/\/$/);
    await customer.reload();
    await expect(customer).toHaveURL(/\/dashboard$/);
  } finally {
    await customer.close();
  }
});
