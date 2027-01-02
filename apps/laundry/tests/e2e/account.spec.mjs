import {test,expect} from '@playwright/test';
import {AxeBuilder} from '@axe-core/playwright';
import {randomUUID} from 'node:crypto';

for(const width of [1280,390]){
 test('public storefront, authentication and authenticated administration at '+width+'px',async({page},testInfo)=>{
  await page.setViewportSize({width,height:844});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('#beranda .hero-preview')).toBeVisible();
  await expect(page.locator('#beranda figcaption')).toHaveText('Contoh tampilan · bukan data aktual');
  await expect(page.locator('#fitur .mumix-feature-card')).toHaveCount(6);
  await expect(page.locator('.marketing-section').filter({has:page.getByRole('heading',{name:'Cara kerja',exact:true})}).locator('.mumix-feature-card')).toHaveCount(3);
  await expect(page.locator('#faq details')).toHaveCount(4);
  await page.locator('#faq summary').first().click();
  await expect(page.locator('#faq details').first()).toHaveAttribute('open','');
  await expect(page.locator('#faq details').first().locator('p')).toBeVisible();
  await page.locator('#faq summary').first().click();
  await expect(page.locator('#faq details').first().locator('p')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  const publicAccessibility=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa']).analyze();
  expect(publicAccessibility.violations).toEqual([]);
  const nav=page.getByRole('navigation',{name:'Navigasi utama'});
  await expect(page.locator('#beranda').getByRole('link',{name:/Masuk|Lihat paket/i})).toHaveCount(0);
  await nav.getByRole('link',{name:'Paket',exact:true}).click();
  await expect(page).toHaveURL(/#paket$/);
  await expect(nav.getByRole('link',{name:'Paket',exact:true})).toHaveAttribute('aria-current','location');
  await expect(page.locator('#paket')).toBeVisible();
  await nav.getByRole('link',{name:'Masuk',exact:true}).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading',{name:'Masuk ke akun'})).toBeVisible();
  await page.locator('input[name=username]').fill('fixture-admin@example.invalid');
  await page.locator('input[name=password]').fill(process.env.PRODUCT_TEST_ADMIN_PASSWORD);
  await page.getByRole('button',{name:'Masuk',exact:true}).click();
  await expect(page).toHaveURL(/dashboard\?area=admin/);
  await expect(page.getByRole('heading',{name:'Ringkasan',exact:true,level:1})).toBeVisible();
  const overviewStats=await page.locator('.ops-admin-stats').boundingBox();
  const revenue=await page.locator('.ops-admin-revenue').boundingBox();
  expect(overviewStats).not.toBeNull();expect(revenue).not.toBeNull();
  if(width===1280)expect(revenue.x).toBeGreaterThan(overviewStats.x);
  else expect(revenue.y).toBeGreaterThan(overviewStats.y);
  await page.setViewportSize({width:320,height:844});
  const stats=page.locator('.ops-admin-stat');
  const count=await stats.count();
  expect(count).toBeGreaterThan(0);
  const first=await stats.nth(0).boundingBox(),second=await stats.nth(1).boundingBox();
  expect(first).not.toBeNull();expect(second).not.toBeNull();
  expect(second.x).toBeGreaterThan(first.x);
  expect(second.x+second.width).toBeLessThanOrEqual(320);
  const last=await stats.last().boundingBox();
  expect(last).not.toBeNull();
  if(count%2===1)expect(last.width).toBeGreaterThan(first.width);
  else expect(last.width).toBeCloseTo(first.width,0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('admin-320.png'),fullPage:true,animations:'disabled'});
  await page.setViewportSize({width,height:844});
  await page.screenshot({path:testInfo.outputPath('admin.png'),fullPage:true,animations:'disabled'});
  const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa']).analyze();
  expect(result.violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  if(width===390){
   await page.getByRole('button',{name:'Buka menu',exact:true}).click();
   const drawer=page.getByRole('dialog',{name:'Menu utama'});
   await expect(drawer).toBeVisible();
   await drawer.getByRole('link',{name:'Paket langganan',exact:true}).click();
   await expect(drawer).toBeHidden();
  }else{
   await page.getByRole('link',{name:'Paket langganan',exact:true}).click();
  }
  await expect(page.getByRole('heading',{name:'Paket langganan',exact:true,level:1})).toBeVisible();
  const name='Bulanan '+randomUUID().slice(0,8);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.getByRole('button',{name:'+ Buat paket',exact:true}).click();
  const form=page.locator('dialog.mumix-modal');
  await expect(form.getByRole('heading',{name:'Buat paket',exact:true})).toBeVisible();
  await expect(form).toHaveCSS('animation-name','none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect(form).toHaveCSS('animation-name','mumix-dashboard-dialog-enter');
  await form.getByLabel('Nama paket',{exact:true}).fill(name);
  await form.getByLabel('Durasi (hari)',{exact:true}).fill('30');
  await form.getByLabel('Harga jual (Rp)',{exact:true}).fill('25000');
  await form.getByRole('button',{name:'Tambah paket',exact:true}).click();
  await expect(form.getByRole('status')).toHaveText('Berhasil disimpan.');
  await form.getByRole('button',{name:'Tutup',exact:true}).click();
  await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
  await page.locator('summary[aria-label="Buka menu akun"]').click();
  await page.getByRole('button',{name:'Keluar',exact:true}).click();
  await expect(page).toHaveURL(/login/);
  await page.goto('/#paket');
  const plans=page.locator('#paket .mumix-subscription-grid');
  await expect(plans.getByRole('heading',{name,exact:true})).toBeVisible();
  await expect(page.locator('.mumix-subscription-empty')).toHaveCount(0);
  await page.goto('/dashboard?area=admin');
  await expect(page).toHaveURL(/login/);
  expect(errors).toEqual([]);
 });
}

import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {openToken} from '../../src/shared/password-email/index.mjs';

const product=JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8')).name.replace(/^mumix-/,'');
const domain={
 kos:{menu:'Kamar',title:'Tambah kamar',fields:{'Nama kamar':'Kamar Melati','Tarif bulanan (Rp)':'400000'}},
 laundry:{menu:'Layanan',title:'Tambah layanan',fields:{'Nama layanan':'Cuci kering','Tarif per kg / satuan (Rp)':'8000','Durasi layanan (menit)':'90'}},
 absen:{menu:'Shift',title:'Tambah shift',fields:{'Nama shift':'Pagi','Jam masuk':'08:00','Jam pulang':'17:00'}},
}[product];

function setupToken(email){
 const {PRODUCT_TEST_ONLY,PRODUCT_TEST_PROJECT:project,PRODUCT_TEST_DB:db,PRODUCT_TEST_SMTP_OUTBOX_KEY:key}=process.env;
 if(!domain||PRODUCT_TEST_ONLY!=='1'||!new RegExp('^'+product+'-test-[a-f0-9]{12}$').test(project??'')||
    db!==product+'_test_'+project.slice(-12)||!/^([a-f0-9]{64})$/.test(key??''))throw Error('Disposable product fixture required');
 const row=execFileSync('docker',['exec','-i',project+'-postgres','psql','-XAt','-v','ON_ERROR_STOP=1',
  '-U','postgres','-d',db,'-v','email='+email],{encoding:'utf8',input:`
   SELECT row_to_json(r) FROM (
    SELECT o.id,o.payload,t.account_id,t.expires_at FROM customer_password_outbox o
    JOIN customer_password_tokens t ON t.id=o.id JOIN accounts a ON a.id=t.account_id
    WHERE a.username=:'email' AND t.purpose='setup' AND o.status='queued'
    ORDER BY t.issued_at DESC LIMIT 1
   ) r;`}).trim();
 if(!row)throw Error('Setup email was not queued');
 const {id,payload,account_id,expires_at}=JSON.parse(row);
 return openToken(payload,key,{product,purpose:'setup',jobId:id,accountId:account_id,email,expiresAt:new Date(expires_at)});
}

test('admin enrollment, owner setup, subscription, business data and exports',async({page,browser})=>{
 test.setTimeout(60000);
 const suffix=randomUUID().slice(0,8),email='owner-'+suffix+'@example.test',password=randomUUID();
 const login=async(target,username,secret)=>{
  await target.goto('/login');
  await target.locator('input[name=username]').fill(username);
  await target.locator('input[name=password]').fill(secret);
  await target.getByRole('button',{name:'Masuk',exact:true}).click();
 };
 await login(page,'fixture-admin@example.invalid',process.env.PRODUCT_TEST_ADMIN_PASSWORD);
 await expect(page).toHaveURL(/dashboard\?area=admin$/);
 await page.getByRole('link',{name:'Paket langganan',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Paket langganan',exact:true,level:1})).toBeVisible();
 const plan='Aktivasi '+suffix;
 await page.getByRole('button',{name:'+ Buat paket',exact:true}).click();
 const planForm=page.locator('dialog.mumix-modal');
 await expect(planForm.getByRole('heading',{name:'Buat paket',exact:true})).toBeVisible();
 await planForm.getByLabel('Nama paket').fill(plan);
 await planForm.getByLabel('Durasi (hari)').fill('30');
 await planForm.getByLabel('Harga jual (Rp)').fill('30000');
 await planForm.getByRole('button',{name:'Tambah paket'}).click();
 await expect(planForm.getByRole('status')).toHaveText('Berhasil disimpan.');
 await planForm.getByRole('button',{name:'Tutup',exact:true}).click();
 await expect(page.getByRole('heading',{name:plan,exact:true})).toBeVisible();
 await page.getByRole('link',{name:'Buat akun pelanggan',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Buat akun pelanggan',exact:true,level:1})).toBeVisible();
 await page.getByLabel('Nama usaha',{exact:true}).fill('Usaha '+suffix);
 await page.getByLabel('Slug',{exact:true}).fill('usaha-'+suffix);
 await page.getByLabel('Email pemilik',{exact:true}).fill(email);
 await page.getByRole('button',{name:'Buat pelanggan dan kirim email'}).click();
 await expect(page.getByRole('status')).toHaveText('Berhasil disimpan.');
 await page.getByRole('link',{name:'Pelanggan',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Pelanggan',exact:true,level:1})).toBeVisible();
 await page.getByLabel('Cari pelanggan',{exact:true}).fill(email);
 await page.getByRole('button',{name:'Cari',exact:true}).click();
 const row=page.getByRole('row').filter({hasText:email});
 await expect(row.locator('td[data-label="Status langganan"]')).toHaveText('Menunggu aktivasi');
 const originalViewport=page.viewportSize();
 await page.setViewportSize({width:320,height:844});
 await expect(row).toHaveCSS('border-top-style','solid');
 const actions=row.locator('td[data-label="Tindakan"]');
 await expect(actions.locator('summary',{hasText:'Kelola langganan'})).toBeVisible();
 const rowBounds=await row.boundingBox();
 expect(rowBounds.x+rowBounds.width).toBeLessThanOrEqual(320);
 const statusBounds=await row.locator('.ops-badge.warning').boundingBox();
 expect(statusBounds).not.toBeNull();
 expect(statusBounds.x+statusBounds.width).toBeLessThanOrEqual(320);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 if(originalViewport)await page.setViewportSize(originalViewport);
 const owner=await browser.newPage({baseURL:process.env.PRODUCT_TEST_ORIGIN});
 try{
  const token=setupToken(email);
  await owner.goto('/login/pengaturan-kata-sandi?tujuan=setup#'+token);
  await expect(owner).toHaveURL(/tujuan=setup$/);
  await owner.getByLabel('Kata sandi baru',{exact:true}).fill(password);
  await owner.getByLabel('Ulangi kata sandi',{exact:true}).fill(password);
  await owner.getByRole('button',{name:'Simpan kata sandi'}).click();
  await expect(owner).toHaveURL(/login\?password=setup$/);
  await login(owner,email,password);
  await expect(owner).toHaveURL(/dashboard$/);
  await expect(owner.getByText(/Langganan tidak aktif/)).toBeVisible();
  await owner.getByRole('link',{name:domain.menu,exact:true}).click();
  await expect(owner.getByRole('heading',{name:domain.menu,exact:true})).toBeVisible();
  const trigger=owner.locator('summary').filter({hasText:domain.title});
  await expect(trigger).toHaveCount(0);
  await row.locator('summary',{hasText:'Kelola langganan'}).click();
  const select=row.locator('select[name=planId]');
  await select.selectOption(await select.locator('option',{hasText:plan}).getAttribute('value'));
  await row.getByRole('button',{name:'Aktifkan',exact:true}).click();
  await expect(row.getByRole('button',{name:'Perpanjang',exact:true})).toBeVisible();
  await expect(row.locator('td[data-label="Status langganan"]')).toHaveText('Aktif');
  await owner.reload();
  await expect(trigger).toBeVisible();
  expect((await trigger.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await owner.emulateMedia({reducedMotion:'reduce'});
  await expect(trigger).toHaveCSS('transition-duration','0s');
  await owner.emulateMedia({reducedMotion:'no-preference'});
  await trigger.click();
  const panel=owner.locator('details').filter({has:trigger});
  await expect(panel).toHaveAttribute('open','');
  for(const [label,value] of Object.entries(domain.fields))await panel.getByLabel(label,{exact:true}).fill(value);
  await panel.getByRole('button',{name:'Simpan',exact:true}).click();
  await expect(owner.getByRole('cell',{name:Object.values(domain.fields)[0],exact:true})).toBeVisible();
  const ownerViewport=owner.viewportSize();
  for(const width of [320,1440]){
   await owner.setViewportSize({width,height:844});
   const record=owner.getByRole('row').filter({hasText:Object.values(domain.fields)[0]});
   await expect(record).toBeVisible();
   expect(await owner.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
   await owner.screenshot({path:test.info().outputPath('owner-records-'+width+'.png'),fullPage:true,animations:'disabled'});
  }
  if(ownerViewport)await owner.setViewportSize(ownerViewport);
  await owner.getByRole('link',{name:'Laporan',exact:true}).click();
  await owner.locator('input[name=from]').fill('2026-01-01');
  await owner.locator('input[name=to]').fill('2026-01-02');
  for(const [label,magic] of [['PDF','%PDF-'],['Excel','PK']]){
   const download=owner.waitForEvent('download',{timeout:15000});
   await owner.getByRole('button',{name:'Unduh '+label}).click();
   const file=await download;
   expect(readFileSync(await file.path()).subarray(0,magic.length).toString()).toBe(magic);
  }
 }finally{await owner.close();}
});

test('storefront at 320px with reduced motion',async({page})=>{
 await page.setViewportSize({width:320,height:800});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/');
 await expect(page.locator('#beranda .hero-preview')).toBeVisible();
 await expect(page.locator('#fitur .mumix-feature-card')).toHaveCount(6);
 expect(await page.evaluate(()=>{
  const hero=document.querySelector('#beranda .hero-art');
  return getComputedStyle(hero).animationName==='none'&&document.documentElement.scrollWidth<=window.innerWidth;
 })).toBe(true);
 await page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('link',{name:'Paket',exact:true}).click();
 await expect(page.locator('#paket')).toBeVisible();
 await expect(page.locator('#paket').locator('.mumix-subscription-empty, .mumix-subscription-grid')).toHaveCount(1);
});
