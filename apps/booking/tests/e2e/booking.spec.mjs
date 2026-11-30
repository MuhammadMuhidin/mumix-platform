import {test,expect} from '@playwright/test';
test('public landing and login validation',async({page})=>{await page.goto('/');await expect(page.getByRole('heading',{name:/Atur jadwal.*Terima reservasi/})).toBeVisible();await page.getByRole('link',{name:'Masuk'}).click();await expect(page.getByRole('heading',{name:'Masuk'})).toBeVisible();await page.getByLabel('Nama pengguna').fill('invalid-fixture');await page.getByLabel('Kata sandi').fill('invalid-fixture-password');await page.getByRole('button',{name:'Masuk'}).click();await expect(page.getByRole('alert')).toContainText('Nama pengguna atau kata sandi salah');});
test('unknown tenant and private token do not disclose records',async({request})=>{const p=await request.get('/api/public/not-a-real-tenant');expect(p.status()).toBe(404);const t=await request.get('/api/status/'+'a'.repeat(43));expect(t.status()).toBe(404);});

test('valid session persists through home, refresh and browser navigation; logout revokes it',async({page,context})=>{
 const password=process.env.BOOKING_TEST_ADMIN_PASSWORD;
 test.skip(!password,'Disposable bootstrap fixture required');
 await page.goto('/login');await page.getByLabel('Nama pengguna').fill('fixture-admin');await page.getByLabel('Kata sandi').fill(password);await page.getByRole('button',{name:'Masuk'}).click();await expect(page).toHaveURL(/\/dashboard$/);
 const cookie=(await context.cookies()).find(c=>c.name==='mumix_booking_session');expect(cookie?.httpOnly).toBe(true);expect(cookie?.expires).toBeGreaterThan(Date.now()/1000);
 await page.goto('/');await expect(page.getByRole('link',{name:'Dashboard'})).toBeVisible();await page.reload();await expect(page.getByRole('link',{name:'Dashboard'})).toBeVisible();
 await page.goto('/login');await expect(page).toHaveURL(/\/dashboard$/);await page.getByRole('button',{name:'Keluar'}).click();await expect(page).toHaveURL(/\/login$/);
 await context.addCookies([cookie]);await page.goto('/dashboard');await expect(page).toHaveURL(/\/login$/);
});
for(const width of [360,390,1440])test('landing responsive '+width,async({page})=>{
 await page.setViewportSize({width,height:844});await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');
 await expect(page.getByRole('heading',{name:'Paket langganan'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 expect(await page.locator('.booking-preview').evaluate(n=>getComputedStyle(n).animationName)).toBe('none');
});

test('admin controls real public package presentation and inactive plans are hidden',async({page,request})=>{
 const password=process.env.BOOKING_TEST_ADMIN_PASSWORD;
 test.skip(!password,'Disposable bootstrap fixture required');
 await page.goto('/login');
 await page.getByLabel('Nama pengguna').fill('fixture-admin');
 await page.getByLabel('Kata sandi').fill(password);
 await page.getByRole('button',{name:'Masuk'}).click();
 await expect(page).toHaveURL(/\/dashboard$/);
 const origin=process.env.BOOKING_TEST_ORIGIN;
 const create={action:'create_package',name:'Fixture semester',description:'',price:427200,regularPrice:534000,durationDays:180,featured:true};
 const invalid=await page.request.post('/api/admin',{headers:{Origin:origin},data:{...create,regularPrice:427200}});
 expect(invalid.status()).toBe(400);
 const res=await page.request.post('/api/admin',{headers:{Origin:origin},data:create});
 expect(res.ok()).toBe(true);
 const {id}=await res.json();
 const duplicate=await page.request.post('/api/admin',{headers:{Origin:origin},data:{...create,name:'Fixture duplicate'}});
 expect(duplicate.status()).toBe(409);
 await page.goto('/');
 const card=page.locator('.booking-price-card').filter({has:page.getByRole('heading',{name:'Fixture semester',exact:true})});
 await expect(card.locator('del')).toHaveText('Rp534.000');
 await expect(card).toContainText('Rp427.200');
 await expect(card).toContainText('Hemat 20%');
 await expect(card).toContainText('Paket unggulan');
 await expect(card).toContainText('Setara Rp71.200 per bulan');
 await card.getByRole('button',{name:'Lihat detail yang didapat'}).click();
 const details=page.getByRole('dialog',{name:'Detail yang didapat'});
 await expect(details.getByRole('heading',{name:'Fitur Mumix Booking'})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(details).not.toBeVisible();
 await expect(card.getByRole('button',{name:'Lihat detail yang didapat'})).toBeFocused();
 const choose=card.getByRole('link',{name:'Pilih paket'});
 if(await choose.count()){
  const href=await choose.getAttribute('href');
  const url=new URL(href);
  expect(url.hostname).toBe('wa.me');
  const message=url.searchParams.get('text');
  expect(message).toContain('Mumix Booking');
  expect(message).toContain('Paket: ');
  expect(message).toMatch(/Durasi: \d+ hari/);
  expect(message).toContain('Harga: Rp427.200');
  expect(message).toContain('Harga normal: Rp534.000');
  expect(message).toContain('Hemat: 20%');
 }

 const update=await page.request.post('/api/admin',{headers:{Origin:origin},data:{...create,action:'update_package',id,active:false}});
 expect(update.ok()).toBe(true);
 await page.reload();
 await expect(card).toHaveCount(0);
 expect((await request.get('/api/admin')).status()).toBe(401);
});
