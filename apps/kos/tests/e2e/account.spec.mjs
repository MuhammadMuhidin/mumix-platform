import {test,expect} from '@playwright/test';
import {AxeBuilder} from '@axe-core/playwright';
import {randomUUID} from 'node:crypto';

for(const width of [1280,390]){
 test('public storefront, authentication and authenticated administration at '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:844});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await page.goto('/login');
  await page.locator('input[name=username]').fill('fixture-admin@example.invalid');
  await page.locator('input[name=password]').fill(process.env.PRODUCT_TEST_ADMIN_PASSWORD);
  await page.getByRole('button',{name:'Masuk',exact:true}).click();
  await expect(page).toHaveURL(/dashboard\?area=admin/);
  await expect(page.getByRole('heading',{name:'Administrasi',exact:true})).toBeVisible();
  const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa']).analyze();
  expect(result.violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  const name='Bulanan '+randomUUID().slice(0,8);
  const form=page.locator('details').filter({has:page.locator('summary').filter({hasText:'Tambah paket'})});
  await form.locator('summary').click();
  await form.getByLabel('Nama paket',{exact:true}).fill(name);
  await form.getByLabel('Durasi (hari)',{exact:true}).fill('30');
  await form.getByLabel('Harga jual (Rp)',{exact:true}).fill('25000');
  await page.getByRole('button',{name:'Tambah paket',exact:true}).click();
  await expect(page.getByRole('cell',{name:width===390?'Nama '+name:name,exact:true})).toBeVisible();
  await page.locator('summary[aria-label="Buka menu akun"]').click();
  await page.getByRole('button',{name:'Keluar',exact:true}).click();
  await expect(page).toHaveURL(/login/);
  await page.goto('/dashboard?area=admin');
  await expect(page).toHaveURL(/login/);
  expect(errors).toEqual([]);
 });
}
