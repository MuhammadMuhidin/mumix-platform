import {test,expect} from '@playwright/test';
for(const route of ['/admin/login','/dashboard/login']) for(const width of [360,390,1440]) test('password reveal keeps geometry '+route+' '+width,async ({page}) => {
  await page.setViewportSize({width,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(route);
  const field=page.getByLabel('Kata sandi',{exact:true});
  const toggle=page.locator('.mumix-password-field').filter({has:field}).locator('.mumix-password-toggle');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAccessibleName('Tampilkan kata sandi');
  await expect(field).toHaveAttribute('type','password');
  await field.fill('fixture-password-123!');
  const bounds=await field.boundingBox();
  const iconBounds=await toggle.boundingBox();
  expect(bounds).not.toBeNull();
  expect(iconBounds).not.toBeNull();
  const check=async()=>{
    const next=await field.boundingBox(), icon=await toggle.boundingBox();
    for(const key of ['x','y','width','height'] as const){
      expect(Math.abs(next![key]-bounds![key])).toBeLessThanOrEqual(1);
      expect(Math.abs(icon![key]-iconBounds![key])).toBeLessThanOrEqual(1);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(field).toHaveValue('fixture-password-123!');
  };
  await toggle.click();
  await expect(field).toHaveAttribute('type','text');
  await expect(toggle).toHaveAccessibleName('Sembunyikan kata sandi');
  await expect(toggle).toHaveAttribute('aria-pressed','true');
  await check();
  await page.getByRole('button',{name:'Sembunyikan kata sandi',exact:true}).click();
  await expect(field).toHaveAttribute('type','password');
  await expect(toggle).toHaveAttribute('aria-pressed','false');
  await check();
  await page.reload();
  await expect(field).toHaveAttribute('type','password');
});

test('customer reset action uses the full mobile card and remains readable',async({page})=>{
 const email=process.env.E2E_ADMIN_EMAIL,password=process.env.E2E_ADMIN_PASSWORD;
 test.skip(!email||!password,'Disposable admin fixture required');
 await page.setViewportSize({width:360,height:800});
 await page.goto('/admin/login');await page.getByLabel('Email',{exact:true}).fill(email!);await page.getByLabel('Kata sandi',{exact:true}).fill(password!);await page.getByRole('button',{name:'Masuk',exact:true}).click();await expect(page).toHaveURL(/\/admin\/?$/);
 await page.goto('/admin?panel=pelanggan');
 const customerEmail='reset-layout-'+Date.now()+'@example.invalid';
 await page.getByLabel('Email pelanggan').fill(customerEmail);
 await page.getByRole('button',{name:'Buat Pelanggan',exact:true}).click();
 await expect(page.getByText('Pelanggan dibuat. Email pengaturan kata sandi masuk antrean.')).toBeVisible();
 await expect(page.getByRole('region',{name:'Kata sandi sementara'})).toHaveCount(0);
 const row=page.locator('.mumix-customer-table tr').filter({hasText:customerEmail});
 await expect(row).toBeVisible();
 const emailCell=row.locator('th[scope="row"]');
 const statusCell=row.locator('td').first();
 expect((await emailCell.boundingBox())!.width).toBeGreaterThan(240);
 expect((await statusCell.boundingBox())!.y).toBeGreaterThan((await emailCell.boundingBox())!.y);
 await expect(row.getByText(/Kata sandi:/)).toBeVisible();
 await row.getByLabel('Aksi untuk '+customerEmail).click();
 const resend=row.getByRole('button',{name:'Kirim ulang email pengaturan kata sandi'});
 await expect(resend).toBeVisible();
 expect(await resend.evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(200);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 await resend.click();
 const confirm=page.getByRole('dialog',{name:'Konfirmasi tindakan'});
 await expect(confirm).toBeVisible();
 await confirm.getByRole('button',{name:'Batal'}).click();
 await expect(confirm).not.toBeVisible();
});

test('direct recovery link hydrates and removes the secret fragment', async ({page}) => {
  const path = '/dashboard/login/pengaturan-kata-sandi';
  for (const purpose of ['setup', 'reset']) {
    const token = 'a'.repeat(64); // Synthetic, never submitted.
    await page.goto(path + '?tujuan=' + purpose + '#' + token);
    await expect(page.getByRole('heading', {name: purpose === 'setup' ? 'Atur kata sandi' : 'Reset kata sandi', exact: true})).toBeVisible();
    await expect(page.getByLabel('Kata sandi baru', {exact:true})).toBeVisible();
    await expect(page.getByLabel('Ulangi kata sandi', {exact:true})).toBeVisible();
    await expect(page.getByText('Memuat…', {exact:true})).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  }
  await page.goto(path + '?tujuan=reset');
  await expect(page.locator('.mumix-auth-card').getByRole('alert')).toHaveText('Tautan tidak valid atau sudah digunakan.');
  await expect(page.getByRole('link', {name:'Minta tautan baru'})).toBeVisible();
  await expect(page.getByLabel('Kata sandi baru', {exact:true})).toHaveCount(0);
});
