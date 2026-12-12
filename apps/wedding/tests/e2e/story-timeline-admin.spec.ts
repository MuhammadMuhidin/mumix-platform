import { expect, test } from '@playwright/test';

test("all six themes present the customer's story as a readable themed timeline", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ['botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura']) {
      await page.goto('/demo/' + theme);
      await page.getByRole('button', { name: 'Buka Undangan' }).click();
      const story = page.locator('#kisah .experience-story-card');
      await expect(story).toBeVisible();
      await expect(story.getByRole('heading', { level: 2 })).toBeVisible();
      const moments = story.locator('.experience-story-item');
      expect(await moments.count()).toBeGreaterThan(0);
      await expect(story.locator('.experience-story-dot')).toHaveCount(await moments.count());
      await expect(story.locator('.experience-story')).toHaveCSS('text-align', 'left');
      await expect(story.getByRole('heading', { level: 2 })).toHaveCSS('text-align', theme === 'botanical' ? 'center' : 'left');
      await expect(story.locator('.experience-story-dot').first()).toHaveCSS('animation-name', 'none');
      const alignment = await story.evaluate(element => {
        const line = element.querySelector('.experience-story');
        const item = element.querySelector('.experience-story-item');
        if (!line || !item) throw new Error('Timeline missing content');
        return {
          cardWidth: element.getBoundingClientRect().width,
          itemWidth: item.getBoundingClientRect().width,
          lineContent: getComputedStyle(line, '::before').content,
          style: getComputedStyle(element).backgroundImage,
        };
      });
      expect(alignment.cardWidth).toBeGreaterThan(250);
      expect(alignment.itemWidth).toBeGreaterThan(100);
      expect(alignment.lineContent).not.toBe('none');
      if (theme === 'botanical') expect(alignment.style).toBe('none');
      else expect(alignment.style).not.toBe('none');
    }
  }
});

test('admin landing is a statistics-only summary with links in the sidebar', async ({ page }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  test.skip(!email || !password, 'Admin credentials are required');
  await page.goto('/admin/login');
  await page.getByLabel('Email', { exact: true }).fill(email ?? '');
  await page.getByLabel('Kata sandi', { exact: true }).fill(password ?? '');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(page.locator('.mumix-admin-stats dt')).toHaveText(['Pelanggan', 'Draf', 'Tayang']);
  await expect(page.locator('.mumix-summary-links')).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  const sidebar = page.getByRole('navigation', { name: 'Bagian dashboard admin' });
  await expect(sidebar.getByRole('link', { name: 'Data Pelanggan' })).toBeVisible();
  await expect(sidebar.getByRole('link', { name: 'Data Tema' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const trigger = page.getByRole('button', { name: 'Buka menu', exact: true });
  await trigger.click();
  const drawer = page.getByRole('dialog', { name: 'Menu utama' });
  await expect(drawer.getByRole('link', { name: 'Data Pelanggan' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.getByLabel('Buka menu akun', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Keluar', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Keluar', exact: true })).toBeHidden();
});

test('admin theme list starts collapsed and expands one theme at a time without losing edits', async ({ page }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  test.skip(!email || !password, 'Admin credentials are required');
  await page.goto('/admin/login');
  await page.getByLabel('Email', { exact: true }).fill(email ?? '');
  await page.getByLabel('Kata sandi', { exact: true }).fill(password ?? '');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);

  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/admin?panel=data-tema');
    const list = page.locator('.mumix-theme-management-list');
    const rows = list.locator('details');
    const opened = list.locator('details[open]');
    expect(await rows.count()).toBeGreaterThan(1);
    await expect(opened).toHaveCount(0);

    const first = rows.nth(0);
    const second = rows.nth(1);
    const firstSummary = first.locator('summary');
    const secondSummary = second.locator('summary');
    const price = first.getByLabel('Harga tampil (Rp)');
    await expect(firstSummary).toBeVisible();
    await expect(firstSummary.locator('.mumix-status')).toBeVisible();
    await expect(price).toBeHidden();
    await firstSummary.click();
    await expect(price).toBeVisible();
    await expect(first.getByRole('button', { name: 'Simpan Harga' })).toBeVisible();
    await expect(first.getByRole('switch')).toBeVisible();
    await price.fill('12345');

    await secondSummary.click();
    await expect(opened).toHaveCount(1);
    await expect(second.getByLabel('Harga coret (Rp)')).toBeVisible();
    await expect(price).toBeHidden();

    await firstSummary.focus();
    await firstSummary.press('Enter');
    await expect(opened).toHaveCount(1);
    await expect(price).toHaveValue('12345');
    await firstSummary.press('Enter');
    await expect(opened).toHaveCount(0);
    await expect(price).toBeHidden();
    expect(await list.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  }
});
