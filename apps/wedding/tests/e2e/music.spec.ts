import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('Admin sets DEMO music and the selected LIVE track follows the invitation lifecycle', async ({ page: admin, browser, baseURL }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Kredensial admin E2E wajib disediakan.');

  await admin.goto('/admin/login');
  await admin.getByLabel('Email', { exact: true }).fill(email);
  await admin.getByLabel('Kata sandi', { exact: true }).fill(password);
  await admin.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.goto('/admin?panel=musik');
  const title = `Musik E2E ${randomUUID()}`;
  await admin.getByLabel('Judul').fill(title);
  await admin.getByLabel('Sumber dan izin penggunaan').fill('Nada sintetis untuk pengujian');
  await admin.getByLabel('MP3 (maks. 5 MiB, 5 menit)').setInputFiles('fixtures/music.mp3');
  await admin.getByRole('button', { name: 'Unggah MP3' }).click();
  const track = admin.getByRole('listitem').filter({ hasText: title });
  await expect(track.getByRole('button', { name: 'Aktifkan' })).toBeVisible();
  await track.getByRole('button', { name: 'Aktifkan' }).click();
  await expect(track.getByRole('button', { name: 'Arsipkan' })).toBeVisible();

  async function openTheme() {
    await admin.goto('/admin?panel=data-tema');
    const summary = admin.locator('summary').filter({ hasText: 'Botanical' });
    await summary.click();
    return admin.locator('details').filter({ has: summary }).getByRole('combobox', { name: 'Trek', exact: true });
  }
  const selector = await openTheme();
  const previous = await selector.inputValue();
  const trackId = await selector.selectOption({ label: title });
  await admin.getByRole('button', { name: 'Simpan Musik DEMO' }).click();
  await expect(admin.getByText('Musik DEMO disimpan.')).toBeVisible();

  const guest = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    const url = `/api/music/demo/botanical/${trackId[0]}`;
    await guest.goto(new URL('/demo/botanical', admin.url()).href);
    const range = await guest.request.get(new URL(url, guest.url()).href, { headers: { range: 'bytes=0-127' } });
    expect(range.status()).toBe(206);
    expect(range.headers()['content-range']).toMatch(/^bytes 0-127\/\d+$/);
    expect((await range.body()).length).toBe(128);
    expect(range.headers()['cache-control']).toBe('private, no-store');

    await guest.getByRole('button', { name: 'Buka Undangan' }).click();
    const pause = guest.getByRole('button', { name: 'Jeda musik' });
    await expect(pause).toBeVisible();
    await expect(pause).toHaveText('');
    await pause.click();
    const play = guest.getByRole('button', { name: 'Putar musik' });
    await expect(play).toBeVisible();
    await play.click();
    await expect(pause).toBeVisible();

    const control = guest.locator('.invitation-music button');
    const audio = guest.locator('.invitation audio');
    await expect(control).toHaveAttribute('data-enabled', 'true');
    await expect(control).toHaveAttribute('data-playing', 'true');
    expect(await control.boundingBox()).toMatchObject({ width: 44, height: 44 });
    const icon = control.locator('svg');
    await expect(icon).toHaveCSS('animation-duration', '8s');
    await guest.emulateMedia({ reducedMotion: 'reduce' });
    await expect(icon).toHaveCSS('animation-name', 'none');
    await guest.emulateMedia({ reducedMotion: 'no-preference' });

    async function visibility(hidden: boolean) {
      await guest.evaluate(value => {
        Object.defineProperty(document, 'hidden', { configurable: true, value });
        document.dispatchEvent(new Event('visibilitychange'));
        if (!value) Reflect.deleteProperty(document, 'hidden');
      }, hidden);
    }
    await visibility(true);
    await expect(audio).toHaveJSProperty('paused', true);
    await expect(control).toHaveAttribute('data-playing', 'false');
    await expect(control).toHaveAttribute('data-enabled', 'true');
    await visibility(false);
    await expect(audio).toHaveJSProperty('paused', false);
    await expect(control).toHaveAttribute('data-playing', 'true');

    // Audible video temporarily suspends music, without changing guest intent.
    await guest.evaluate(() => {
      const video = document.createElement('video');
      video.id = 'music-interruption-test';
      Object.defineProperty(video, 'paused', { configurable: true, value: false });
      document.querySelector('.invitation-open-content')!.append(video);
      video.dispatchEvent(new Event('play'));
    });
    await expect(audio).toHaveJSProperty('paused', true);
    await guest.evaluate(() => {
      const video = document.querySelector<HTMLVideoElement>('#music-interruption-test')!;
      Object.defineProperty(video, 'paused', { configurable: true, value: true });
      video.dispatchEvent(new Event('pause'));
      video.remove();
    });
    await expect(audio).toHaveJSProperty('paused', false);

    // Manual stop is not undone by background or page-cache transitions.
    await pause.click();
    await expect(play).toBeVisible();
    await expect(control).toHaveAttribute('data-enabled', 'false');
    await expect(icon).toHaveCSS('animation-name', 'none');
    await visibility(true);
    await visibility(false);
    await expect(audio).toHaveJSProperty('paused', true);

    await play.click();
    await expect(audio).toHaveJSProperty('paused', false);
    await guest.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await expect(audio).toHaveJSProperty('paused', true);
    await guest.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')));
    await expect(audio).toHaveJSProperty('paused', false);

    await (await openTheme()).selectOption(previous);
    await admin.getByRole('button', { name: 'Simpan Musik DEMO' }).click();
    await expect(admin.getByText('Musik DEMO disimpan.')).toBeVisible();
    expect((await guest.request.get(new URL(url, guest.url()).href)).status()).toBe(404);
    const slug = `musik-e2e-${randomUUID().slice(0, 12)}`;
    const customerEmail = `${slug}@example.test`;
    await admin.goto('/admin?panel=pelanggan');
    await admin.getByLabel('Email pelanggan').fill(customerEmail);
    await admin.getByRole('button', { name: 'Buat Pelanggan' }).click();
    const issued = admin.getByRole('region', { name: 'Kata sandi sementara' });
    await issued.getByRole('button', { name: 'Tampilkan', exact: true }).click();
    const temporaryPassword = await issued.getByText(/^[0-9a-f]{64}$/).innerText();

    await admin.goto('/admin?panel=tema');
    await admin.getByLabel('Pelanggan', { exact: true }).selectOption({ label: customerEmail });
    await admin.getByLabel('Tema', { exact: true }).selectOption({ label: 'Botanical' });
    await admin.getByRole('button', { name: 'Tetapkan Tema' }).click();
    await expect(admin.getByRole('region', { name: 'Menunggu publikasi' }).getByText(customerEmail)).toBeVisible();

    const customer = await browser.newPage({ baseURL });
    try {
      await customer.goto('/dashboard/login');
      await customer.getByLabel('Email', { exact: true }).fill(customerEmail);
      await customer.getByLabel('Kata sandi', { exact: true }).fill(temporaryPassword);
      await customer.getByRole('button', { name: 'Masuk', exact: true }).click();
      await expect(customer).toHaveURL(/\/dashboard\/change-password$/);
      await customer.getByLabel('Kata sandi baru', { exact: true }).fill(`Pelanggan-${slug}`);
      await customer.getByLabel('Ulangi kata sandi', { exact: true }).fill(`Pelanggan-${slug}`);
      await customer.getByRole('button', { name: 'Simpan kata sandi' }).click();
      await customer.getByRole('link', { name: 'Buka Undangan' }).click();

      await expect(customer.getByRole('combobox', { name: 'Trek', exact: true })).toHaveValue('');
      await customer.getByRole('combobox', { name: 'Trek', exact: true }).selectOption({ label: title });
      await customer.getByLabel('Alamat undangan (slug)').fill(slug);
      await customer.getByLabel('Nama mempelai perempuan').fill('Ani');
      await customer.getByLabel('Nama mempelai laki-laki').fill('Budi');
      for (const label of ['Nama ayah mempelai perempuan', 'Nama ibu mempelai perempuan',
        'Nama ayah mempelai laki-laki', 'Nama ibu mempelai laki-laki']) {
        await customer.getByLabel(label).fill('Keluarga');
      }
      const event = customer.getByRole('group', { name: 'Acara utama' });
      await event.getByLabel('Nama acara').fill('Resepsi');
      await event.getByLabel('Tanggal').fill('2027-12-31');
      await event.getByLabel('Waktu (WIB)').fill('11:00');
      await event.getByLabel('Lokasi', { exact: true }).fill('Gedung');
      await event.getByLabel('Alamat lokasi').fill('Bogor');
      const orderId = new URL(customer.url()).pathname.split('/').at(-1);
      await customer.getByRole('button', { name: 'Review', exact: true }).click();
      await expect(customer).toHaveURL(/\/review$/);
      const reviewAudio = `/api/music/review/${orderId}/${trackId[0]}`;
      await customer.getByRole('button', { name: 'Buka Undangan' }).click();
      await expect(customer.getByRole('button', { name: 'Jeda musik' })).toBeVisible();
      expect((await guest.request.get(reviewAudio)).status()).toBe(404);
      await customer.getByRole('button', { name: 'Publikasikan', exact: true }).click();
      await customer.getByRole('dialog', { name: 'Konfirmasi tindakan' })
        .getByRole('button', { name: 'Publikasikan' }).click();
      await expect(customer.getByText('Undangan sudah LIVE.')).toBeVisible();
      expect(await customer.evaluate(async (url) => (await fetch(url)).status, reviewAudio)).toBe(404);
    } finally {
      await customer.close();
    }

    const liveAudio = `/api/music/live/${slug}/${trackId[0]}`;
    expect((await guest.request.get(liveAudio)).status()).toBe(200);
    await admin.goto('/admin?panel=musik');
    await track.getByRole('button', { name: 'Arsipkan' }).click();
    await expect(track.getByText('Diarsipkan')).toBeVisible();
    expect((await guest.request.get(liveAudio)).status()).toBe(200);

    await admin.goto('/admin?panel=undangan');
    const invitation = admin.getByRole('region', { name: 'Pantau undangan' })
      .getByRole('listitem').filter({ hasText: customerEmail });
    await invitation.getByRole('button', { name: 'Manual Expire' }).click();
    await admin.getByRole('dialog', { name: 'Konfirmasi tindakan' })
      .getByRole('button', { name: 'Manual Expire' }).click();
    await expect(invitation.getByText('Kedaluwarsa', { exact: true })).toBeVisible();
    expect((await guest.request.get(liveAudio)).status()).toBe(410);
  } finally {
    await guest.close();
  }
});
