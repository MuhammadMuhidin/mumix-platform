import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {openToken} from '../../src/shared/password-email/index.mjs';

function queuedPasswordToken(email,purpose){
 const project=process.env.BOOKING_TEST_PROJECT, db=process.env.BOOKING_TEST_DB, key=process.env.BOOKING_TEST_SMTP_OUTBOX_KEY;
 if(process.env.BOOKING_TEST_ONLY!=='1'||!/^booking-test-[a-f0-9]{12}$/.test(project??'')||
    db!=='booking_test_'+project.slice('booking-test-'.length)||!/^([a-f0-9]{64})$/.test(key??''))
  throw Error('Disposable Booking outbox fixture required');
 const row=execFileSync('docker',['exec','-i',project+'-postgres','psql','-XAt','-v','ON_ERROR_STOP=1',
  '-U','postgres','-d',db,'-v','email='+email,'-v','purpose='+purpose],{encoding:'utf8',input:`
   SELECT row_to_json(r) FROM (
    SELECT o.id,o.payload,t.account_id,t.expires_at FROM customer_password_outbox o
    JOIN customer_password_tokens t ON t.id=o.id JOIN accounts a ON a.id=t.account_id
    WHERE COALESCE(t.target_email,a.username)=:'email' AND t.purpose=:'purpose' AND o.status='queued'
    ORDER BY t.issued_at DESC LIMIT 1
   ) r;
  `}).trim();
 if(!row)throw Error('Missing queued Booking fixture mail');
 const {id,payload,account_id,expires_at}=JSON.parse(row);
 return openToken(payload,key,{product:'booking',purpose,jobId:id,accountId:account_id,email,expiresAt:new Date(expires_at)});
}

async function completeEmailRecovery(page,email,purpose,{login=true}={}){
 const token=queuedPasswordToken(email,purpose);
 const response=await page.goto('/login/pengaturan-kata-sandi?tujuan='+purpose+'#'+token);
 expect(response?.headers()['referrer-policy']).toBe('no-referrer');
 expect(response?.headers()['cache-control']).toContain('no-store');
 await expect(page.getByRole('heading',{name:purpose==='setup'?'Atur kata sandi':'Reset kata sandi'})).toBeVisible();
 await expect(page).toHaveURL(new RegExp('tujuan='+purpose+'$'));
 await expect(page.getByLabel('Kata sandi saat ini',{exact:true})).toHaveCount(0);
 const secret='Permanent-'+crypto.randomUUID();
 await page.getByLabel('Kata sandi baru',{exact:true}).fill(secret);
 await page.getByLabel('Ulangi kata sandi',{exact:true}).fill(secret);
 await page.getByRole('button',{name:'Simpan kata sandi',exact:true}).click();
 await expect(page).toHaveURL(purpose==='setup'?/\/login\?password=setup$/:/\/login\?password=changed$/);
 if(login){
  await page.getByLabel('Email atau nama pengguna',{exact:true}).fill(email);
  await page.getByLabel('Kata sandi',{exact:true}).fill(secret);
  await page.getByRole('button',{name:'Masuk',exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
 }
 return secret;
}

test('public landing and login validation',async({page})=>{await page.goto('/');await expect(page.getByRole('heading',{name:/Atur jadwal.*Terima reservasi/})).toBeVisible();await page.getByRole('link',{name:'Masuk'}).click();await expect(page.getByRole('heading',{name:'Masuk ke akun',exact:true})).toBeVisible();await page.getByLabel('Email atau nama pengguna',{exact:true}).fill('invalid-fixture');await page.getByRole('textbox', {name: 'Kata sandi'}).fill('invalid-fixture-password');await page.getByRole('button',{name:'Masuk'}).click();await expect(page.locator('form').getByRole('alert')).toContainText('Email, nama pengguna, atau kata sandi salah');});
test('unknown tenant and private token do not disclose records',async({request})=>{const p=await request.get('/api/public/not-a-real-tenant');expect(p.status()).toBe(404);const t=await request.get('/api/status/'+'a'.repeat(43));expect(t.status()).toBe(404);});
test('login links to the forgot form and requests return generic feedback',async({page})=>{
 await page.goto('/login');
 const fieldLocator=page.getByLabel('Kata sandi',{exact:true}),linkLocator=page.getByRole('link',{name:'Lupa kata sandi?'}),buttonLocator=page.getByRole('button',{name:'Masuk',exact:true});
 await Promise.all([expect(fieldLocator).toBeVisible(),expect(linkLocator).toBeVisible(),expect(buttonLocator).toBeVisible()]);
 const [field,link,button]=await Promise.all([fieldLocator.boundingBox(),linkLocator.boundingBox(),buttonLocator.boundingBox()]);
 expect(field&&link&&button&&field.y<link.y&&link.y<button.y).toBe(true);
 await page.getByRole('link',{name:'Lupa kata sandi?'}).click();
 await expect(page.getByRole('heading',{name:'Lupa kata sandi'})).toBeVisible();
 await page.getByLabel('Email',{exact:true}).fill('booking-fixture-missing@example.test');
 const rejected=await page.request.post('/api/password-recovery',{headers:{Origin:'https://invalid.example.test'},data:{email:'booking-fixture-missing@example.test'}});
 expect(rejected.status()).toBe(403);
 await page.getByRole('button',{name:'Kirim tautan reset'}).click();
 await expect(page.getByRole('status')).toHaveText('Jika email tersebut memenuhi syarat, tautan reset kata sandi akan dikirim.');
 await page.getByRole('link',{name:'Kembali ke halaman masuk'}).click();
 await expect(page).toHaveURL(/\/login$/);
});

test('valid session persists through home, refresh and browser navigation; logout revokes it',async({page,context})=>{
 const password=process.env.BOOKING_TEST_ADMIN_PASSWORD;
 expect(password,'Disposable bootstrap fixture required').toBeTruthy();
 await page.goto('/login?area=admin');await expect(page.getByRole('heading',{name:'Masuk ke akun',exact:true})).toBeVisible();await page.getByLabel('Email atau nama pengguna',{exact:true}).fill('fixture-admin');await page.getByRole('textbox', {name: 'Kata sandi'}).fill(password);await page.getByRole('button',{name:'Masuk'}).click();await page.waitForURL('**/dashboard?area=admin', {timeout: 30000}).catch(async ()=>{const error=await page.locator('form').getByRole('alert').textContent().catch(()=>'no alert');throw new Error('Login failed: '+error);});await expect(page).toHaveURL(/\/dashboard\?area=admin$/);
 const cookie=(await context.cookies()).find(c=>c.name==='__Host-booking-admin-session');expect(cookie?.httpOnly).toBe(true);expect(cookie?.expires).toBeGreaterThan(Date.now()/1000);
 await page.goto('/');await expect(page.getByRole('link',{name:'Dashboard',exact:true})).toHaveAttribute('href','/dashboard?area=admin');await page.reload();await expect(page.getByRole('link',{name:'Dashboard',exact:true})).toHaveAttribute('href','/dashboard?area=admin');
 await page.goto('/login?area=admin');await page.waitForURL('**/dashboard?area=admin', {timeout: 30000}).catch(async ()=>{const error=await page.locator('form').getByRole('alert').textContent().catch(()=>'no alert');throw new Error('Login failed: '+error);});await expect(page).toHaveURL(/\/dashboard\?area=admin$/);await page.getByLabel('Buka menu akun').click();await page.getByRole('button',{name:'Keluar'}).click();await expect(page).toHaveURL(/\/login\?area=admin$/);
 await context.addCookies([cookie]);await page.goto('/dashboard?area=admin');await expect(page).toHaveURL(/\/login\?area=admin$/);
});
for(const width of [360,390,1440])test('landing responsive '+width,async({page})=>{
 await page.setViewportSize({width,height:844});await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');
 await expect(page.getByRole('heading',{name:'Paket langganan'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 expect(await page.locator('.booking-preview').evaluate(n=>getComputedStyle(n).animationName)).toBe('none');
});

test('admin controls real public package presentation and inactive plans are hidden',async({page,request})=>{
 const password=process.env.BOOKING_TEST_ADMIN_PASSWORD;
 expect(password,'Disposable bootstrap fixture required').toBeTruthy();
 await page.goto('/login?area=admin');await expect(page.getByRole('heading',{name:'Masuk ke akun',exact:true})).toBeVisible();
 await page.getByLabel('Email atau nama pengguna',{exact:true}).fill('fixture-admin');
 await page.getByRole('textbox', {name: 'Kata sandi'}).fill(password);
 await page.getByRole('button',{name:'Masuk'}).click();
 await page.waitForURL('**/dashboard?area=admin', {timeout: 30000}).catch(async ()=>{const error=await page.locator('form').getByRole('alert').textContent().catch(()=>'no alert');throw new Error('Login failed: '+error);});await expect(page).toHaveURL(/\/dashboard\?area=admin$/);
 const origin=process.env.BOOKING_TEST_ORIGIN;
 const create={action:'create_package',name:'Fixture semester',description:'',price:427200,regularPrice:534000,durationDays:180,featured:true};
 const invalid=await page.request.post('/api/admin',{headers:{Origin:origin},data:{...create,regularPrice:427200}});
 expect(invalid.status()).toBe(400);
 const res=await page.request.post('/api/admin',{headers:{Origin:origin},data:create});
 expect(res.ok()).toBe(true);
 const {id}=await res.json();
 await page.goto('/dashboard?bagian=paket&area=admin');
 const plan=page.locator('.booking-admin-plan-card').filter({has:page.getByRole('heading',{name:'Fixture semester',exact:true})});
 await expect(plan).toBeVisible();
 await expect(plan).toContainText('Rp427.200');
 await expect(plan.locator('del')).toHaveText('Rp534.000');
 await expect(plan).toContainText('Hemat 20%');
 await expect(plan).toContainText('180 hari');
 await expect(plan.locator('.booking-plan-status')).toHaveText('Aktif');
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await plan.getByRole('button',{name:'Edit paket Fixture semester'}).click();
  const form=page.locator('.booking-admin-plan-form');
  await expect(form.getByRole('heading',{name:'Edit paket',exact:true})).toBeVisible();
  await expect(form.getByLabel('Nama',{exact:true})).toHaveValue('Fixture semester');
  await expect(form.getByLabel('Harga jual (rupiah)')).toHaveValue('427200');
  await form.getByRole('button',{name:'Batal'}).click();
  await expect(form).toHaveCount(0);await expect(page.getByRole('button',{name:'Tambah paket'})).toBeVisible();
 }

 const duplicate=await page.request.post('/api/admin',{headers:{Origin:origin},data:{...create,name:'Fixture duplicate'}});
 expect(duplicate.status()).toBe(409);
 await page.goto('/');
 const card=page.locator('.mumix-subscription-card').filter({has:page.getByRole('heading',{name:'Fixture semester',exact:true})});
 await expect(card.locator('del')).toHaveText('Rp534.000');
 await expect(card).toContainText('Rp427.200');
 await expect(card).toContainText('Hemat 20%');
 await expect(card).toContainText('Paket unggulan');
 const originalViewport=page.viewportSize();
 await page.setViewportSize({width:390,height:844});
 expect(await page.locator('.mumix-subscription-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1);
 if(originalViewport) await page.setViewportSize(originalViewport);
 await expect(card).toContainText('Setara Rp71.200 per bulan');
 const detailTrigger=card.getByRole('button',{name:'Lihat detail yang didapat'});
 await expect(detailTrigger).toHaveCSS('color','rgb(120, 86, 184)');
 await expect(detailTrigger).toHaveCSS('background-color','rgb(240, 234, 249)');
 await detailTrigger.hover();
 await expect(detailTrigger).toHaveCSS('background-color','rgb(120, 86, 184)');
 await expect(detailTrigger).toHaveCSS('color','rgb(255, 255, 255)');
 await detailTrigger.click();
 const details=page.getByRole('dialog',{name:'Detail yang didapat'});
 await expect(details.getByRole('heading',{name:'Fitur Mumix Reservasi'})).toBeVisible();
 await expect(details.getByRole('button')).toHaveCount(1);
 await details.getByRole('button',{name:'Tutup',exact:true}).click();
 await expect(details).not.toBeVisible();
 await expect(card.getByRole('button',{name:'Lihat detail yang didapat'})).toBeFocused();
 await card.getByRole('button',{name:'Lihat detail yang didapat'}).click();
 await page.keyboard.press('Escape');
 await expect(details).not.toBeVisible();
 await expect(card.getByRole('button',{name:'Lihat detail yang didapat'})).toBeFocused();
 await expect(card.locator('.mumix-subscription-cta').first()).toBeVisible();
 await expect(card.locator('.mumix-subscription-cta').first()).toHaveCSS('border-radius','8px');
 const choose=card.getByRole('link',{name:'Pilih paket'});
 if(await choose.count()){
  const href=await choose.getAttribute('href');
  const url=new URL(href);
  expect(url.hostname).toBe('wa.me');
  const message=url.searchParams.get('text');
  expect(message).toContain('Mumix Reservasi');
  expect(message).toContain('Paket: ');
  expect(message).toMatch(/Durasi: \d+ hari/);
  expect(message).toContain('Harga: Rp427.200');
  expect(message).toContain('Harga normal: Rp534.000');
  expect(message).toContain('Hemat: 20%');
 } else {
  await expect(card.getByRole('button',{name:'Pilih paket'})).toBeDisabled();
  await expect(card).toContainText('Pemesanan WhatsApp belum tersedia.');
 }

 const update=await page.request.post('/api/admin',{headers:{Origin:origin},data:{...create,action:'update_package',id,active:false}});
 expect(update.ok()).toBe(true);
 await page.reload();
 await expect(card).toHaveCount(0);
 expect((await request.get('/api/admin')).status()).toBe(401);
});

for(const width of [390,1440])test('canonical store navigation '+width,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.goto('/');
 await expect(page.locator('.booking-hero a[href^="https://wa.me/"]')).toHaveCount(0);
 await expect(page.locator('main footer')).toHaveCount(1);
 await expect(page.locator('main footer.mumix-ecosystem-footer')).toBeVisible();
 await expect(page.locator('body > .mumix-work-footer')).not.toBeVisible();
 await expect(page.getByRole('heading',{name:'Pertanyaan umum',exact:true})).toBeVisible();
 const nav=page.getByRole('navigation',{name:'Navigasi utama'});
 await expect(nav).toBeVisible();
 await expect(nav.getByRole('link')).toHaveCount(3);
 await expect(page.locator('a[href="#paket"],a[href="/#paket"]')).toHaveCount(1);
 await expect(nav.getByRole('link',{name:'Beranda',exact:true})).toHaveAttribute('aria-current','page');
 await nav.getByRole('link',{name:'Paket',exact:true}).click();
 await expect(nav.getByRole('link',{name:'Paket',exact:true})).toHaveAttribute('aria-current','location');
 const bounds=await nav.boundingBox();
 if(width===390){
  expect(bounds?.x).toBeGreaterThan(0);
  expect((bounds?.x??0)+(bounds?.width??0)).toBeLessThan(width);
  expect((bounds?.y??0)+(bounds?.height??0)).toBeLessThan(844);
  expect(await nav.evaluate(n=>getComputedStyle(n).position)).toBe('fixed');
  await expect(nav.locator('svg').first()).toBeVisible();
 }
 await expect(nav.getByRole('link',{name:'Masuk',exact:true})).toBeVisible();
});

for(const width of [390,1440])test('consistent login card '+width,async({page})=>{
 await page.setViewportSize({width,height:844});await page.goto('/login?area=admin');
 const card=page.locator('.mumix-auth-card');await expect(card).toBeVisible();
 await expect(card.getByRole('heading',{name:'Masuk ke akun',exact:true})).toBeVisible();
 await expect(card.locator('.mumix-auth-icon svg')).toBeVisible();
 await expect(card.getByRole('button',{name:'Masuk',exact:true})).toBeVisible();
 await expect(page.getByText(/Powered by/i)).not.toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 const bounds=await card.boundingBox();expect(bounds?.width??0).toBeLessThanOrEqual(431);
});

// Reuse a real browser login for administrative setup in this worker.
// Each test still gets its own context. Logout/revocation tests log in independently.
let setupCookies;
async function openAdmin(page){
 if(!setupCookies){
  await page.goto('/login?area=admin');
  await expect(page.getByRole('heading',{name:'Masuk ke akun',exact:true})).toBeVisible();
  await page.getByLabel('Email atau nama pengguna',{exact:true}).fill('fixture-admin');
  await page.getByLabel('Kata sandi',{exact:true}).fill(process.env.BOOKING_TEST_ADMIN_PASSWORD);
  await page.getByRole('button',{name:'Masuk',exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard\?area=admin$/);
  setupCookies=(await page.context().cookies()).filter(c=>c.name==='__Host-booking-admin-session');
  expect(setupCookies).toHaveLength(1);
 }else{
  await page.context().addCookies(setupCookies);
  await page.goto('/dashboard?area=admin');
  await expect(page).toHaveURL(/\/dashboard\?area=admin$/);
 }
}
for(const width of [320,390,768,1440])test('authenticated admin sections and account '+width,async({page})=>{
 await page.setViewportSize({width,height:844});
 await openAdmin(page);
 await expect(page.locator('.booking-admin-customers .mumix-record-toolbar')).toBeVisible();
 if(width===320){
  const stats=page.locator('.booking-admin-customers .booking-work-stats article');
  const count=await stats.count();
  expect(count).toBeGreaterThan(0);
  const first=await stats.first().boundingBox();
  const last=await stats.last().boundingBox();
  const filter=await page.getByRole('combobox',{name:'Status akun',exact:true}).boundingBox();
  expect(first).not.toBeNull();expect(last).not.toBeNull();expect(filter).not.toBeNull();
  if(count%2===1)expect(last.width).toBeGreaterThan(first.width);
  else expect(last.width).toBeCloseTo(first.width,0);
  expect(filter.width).toBeGreaterThan(200);
 }
 if(width===320||width===1440)await page.screenshot({path:test.info().outputPath('admin-customers-'+width+'.png'),fullPage:true,animations:'disabled'});
 const account=page.getByLabel('Buka menu akun');await expect(account).toBeVisible();
 const bounds=await account.boundingBox();expect(bounds.x+bounds.width).toBeLessThanOrEqual(width);
 await account.click();await expect(page.getByRole('button',{name:'Keluar'})).toBeVisible();await page.keyboard.press('Escape');
 const trigger=page.getByRole('button',{name:'Buka menu'});
 if(width<=704){
  await expect(trigger).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  const hitArea=await trigger.boundingBox();
  expect(hitArea.width).toBeGreaterThanOrEqual(44);
  expect(hitArea.height).toBeGreaterThanOrEqual(44);
  await trigger.focus();
  await expect(trigger).toHaveCSS('outline-style','solid');
  await trigger.press('Enter');
  await expect(page.getByRole('dialog',{name:'Menu utama'})).toBeVisible();
 }else{
  await expect(trigger).toBeHidden();
  await expect(page.locator('.mumix-dashboard-side nav')).toHaveCSS('display','grid');
  const sidebar=await page.locator('.mumix-dashboard-side').boundingBox(),content=await page.locator('.mumix-dashboard-content').boundingBox();
  expect(sidebar.x+sidebar.width).toBeLessThanOrEqual(content.x+1);
 }
 const nav=width<=704?page.getByRole('dialog',{name:'Menu utama'}).getByRole('navigation'):page.locator('.mumix-dashboard-side nav');
 await expect(nav.getByRole('link')).toHaveText(['Pelanggan','Paket langganan','Aktivasi langganan','Monitoring','Pengaturan akun']);
 await expect(nav.getByRole('link',{name:'Monitoring',exact:true})).toHaveAttribute('href','/dashboard?bagian=monitoring&area=admin');
 await nav.getByRole('link',{name:'Paket langganan'}).click();
 await expect(page).toHaveURL(/bagian=paket/);await expect(page.getByRole('button',{name:'Tambah paket'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Tambah pelanggan'})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 expect(await page.locator('body').evaluate(el=>getComputedStyle(el).paddingBottom)).toBe('0px');
});


test('active owner onboarding reflects saved resources, while admins and inactive owners do not see it',async({page,browser})=>{
 test.setTimeout(120000);
 const adminPassword=process.env.BOOKING_TEST_ADMIN_PASSWORD;
 expect(adminPassword,'Disposable bootstrap fixture required').toBeTruthy();
 await openAdmin(page);
 await expect(page.locator('.mumix-onboarding')).toHaveCount(0);
 const suffix=crypto.randomUUID().slice(0,8),username='setup+'+suffix+'@example.test',origin=process.env.BOOKING_TEST_ORIGIN;
 const send=async data=>{const r=await page.request.post('/api/admin',{headers:{Origin:origin},data});expect(r.ok()).toBe(true);return r.json();};
 const rejected=await page.request.post('/api/admin',{headers:{Origin:origin},data:{action:'create_owner',name:'Setup '+suffix,username,password:'manual override forbidden'}});expect(rejected.status()).toBe(400);
 const invalidEmail=await page.request.post('/api/admin',{headers:{Origin:origin},data:{action:'create_owner',name:'Invalid email '+suffix,username:'not-an-email'}});expect(invalidEmail.status()).toBe(400);
 const tenant=await send({action:'create_owner',name:'Setup '+suffix,username:username.toUpperCase()});
 expect(tenant.email).toBe(username);expect(tenant).not.toHaveProperty('credential');
 const plan=await send({action:'create_package',name:'Setup '+suffix,description:'',price:1000,durationDays:30,featured:false});
 await send({action:'activate',tenantId:tenant.id,packageId:plan.id,reference:'setup-'+suffix});
 const context=await browser.newContext({baseURL:origin});
 try{const owner=await context.newPage();owner.setDefaultTimeout(10000);await completeEmailRecovery(owner,username,'setup');
 const accountViewport=owner.viewportSize();
 for(const width of [390,1440]){
  await owner.setViewportSize({width,height:844});
  await owner.getByLabel('Buka menu akun').click();
  const menu=owner.locator('.mumix-dashboard-account');
  const subscription=menu.getByRole('link',{name:'Langganan',exact:true});
  if(width===1440)await subscription.press('Enter');else await subscription.click();
  await expect(menu).toHaveJSProperty('open',false);
  await expect(owner).toHaveURL(/\/dashboard\?bagian=langganan-saya$/);
  await expect(owner.getByRole('heading',{name:'Langganan saya',exact:true})).toBeVisible();
  await owner.goto('/dashboard');
 }
 if(accountViewport)await owner.setViewportSize(accountViewport);
 const setup=owner.getByRole('region',{name:'Siapkan layanan reservasi Anda'});await expect(setup).toBeVisible();await expect(setup.locator('li').filter({hasText:'Tambahkan sumber daya aktif'})).toContainText('Belum selesai');
 await owner.goto('/dashboard?bagian=usaha');
 const profileForm=owner.locator('.booking-profile-form');await expect(profileForm).toBeVisible();
 await profileForm.getByLabel('Alamat reservasi (slug)').fill('setup-'+suffix);
 await profileForm.getByRole('button',{name:'Aturan',exact:true}).click();
 const minUnit=profileForm.getByLabel('Satuan pemesanan paling lambat',{exact:true}),maxUnit=profileForm.getByLabel('Satuan pemesanan paling jauh',{exact:true});
 const ruleLabels=['Pemesanan paling lambat','Pemesanan paling jauh','Batas pembayaran','Check-in paling awal','Toleransi terlambat'];
 const originalRulesViewport=owner.viewportSize();
 for(const width of [320,360,390,430,768,1440]){
  await owner.setViewportSize({width,height:844});
  const panel=profileForm.locator('[data-profile-tab="rules"]');
  await expect(panel.locator('.booking-rule-field > label')).toHaveText(ruleLabels);
  const geometry=await panel.evaluate(el=>{
   const nodes=[...el.querySelectorAll('.booking-rule-field>label,.booking-rule-heading h3,.booking-rule-heading p,.booking-profile-hint,.booking-rule-timeline strong,.booking-rule-timeline span,.booking-rule-sim-facts dt,.booking-rule-sim-facts dd')];
   const overflowing=nodes.filter(n=>{
    const range=document.createRange();range.selectNodeContents(n);const box=n.getBoundingClientRect();
    return [...range.getClientRects()].some(r=>r.left<box.left-1||r.right>box.right+1);
   });
   const controls=[...el.querySelectorAll('.booking-rule-field input,.booking-rule-field select')].every(n=>{
    const r=n.getBoundingClientRect(),parent=n.parentElement.getBoundingClientRect();
    return r.width>0&&r.height>=44&&r.left>=parent.left-1&&r.right<=parent.right+1;
   });
   return {overflowing:overflowing.map(n=>[n.tagName,n.className,n.textContent]),controls,fit:el.scrollWidth<=el.clientWidth+1};
  });
  expect(geometry,'Rules at '+width).toEqual({overflowing:[],controls:true,fit:true});
  expect(await owner.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 }
 if(originalRulesViewport)await owner.setViewportSize(originalRulesViewport);
 await expect(minUnit).toHaveValue('minute');await expect(maxUnit).toHaveValue('day');
 await expect(maxUnit.locator('option')).toHaveCount(3);await expect(minUnit.locator('option')).toHaveCount(3);
 await expect(profileForm.locator('input[name="leadMax"]')).toHaveValue('30');
 await maxUnit.selectOption('hour');await expect(profileForm.locator('input[name="leadMax"]')).toHaveValue('720');
 await maxUnit.selectOption('day');await profileForm.locator('input[name="leadMax"]').fill('45');
 await minUnit.selectOption('hour');await profileForm.locator('input[name="leadMin"]').fill('2');
 await expect(profileForm.getByRole('region',{name:'Simulasi reservasi'})).toContainText('12.00');
 await profileForm.getByRole('button',{name:'Simpan perubahan'}).click();
 await expect(profileForm.getByRole('alert')).toContainText('Tambahkan minimal satu');
 await profileForm.getByRole('button',{name:'+ Tambah jadwal',exact:true}).click();
 const period=owner.getByRole('dialog',{name:'Tambah jadwal',exact:true});
 await period.getByLabel('Hari').selectOption('5');await period.getByLabel('Jam buka').fill('22:00');await period.getByLabel('Jam tutup').fill('22:00');
 await expect(period.getByLabel('Konfirmasi buka 24 jam')).toBeVisible();
 await period.getByRole('button',{name:'Terapkan jadwal'}).click();await expect(period.getByRole('alert')).toContainText('Konfirmasi buka 24 jam');
 await period.getByLabel('Konfirmasi buka 24 jam').check();await expect(period.getByText('Jumat, 22:00 – Sabtu, 22:00 · 24 jam (buka 24 jam)',{exact:true})).toBeVisible();
 await period.getByLabel('Jam tutup').fill('02:00');await expect(period.getByLabel('Konfirmasi buka 24 jam')).toHaveCount(0);await expect(period.getByText('Jumat, 22:00 – Sabtu, 02:00 · 4 jam',{exact:true})).toBeVisible();
 await period.getByRole('button',{name:'Terapkan jadwal'}).click();await expect(period).toHaveCount(0);
 await expect(profileForm.getByText('Jumat, 22:00 – Sabtu, 02:00 · 4 jam',{exact:true})).toBeVisible();
 await profileForm.getByRole('button',{name:'Simpan profil'}).click();
 await owner.getByRole('dialog',{name:'Konfirmasi perubahan'}).getByRole('button',{name:'Simpan perubahan'}).click();
 await expect(owner.getByRole('status')).toContainText('Tersimpan');
 await owner.reload();await profileForm.getByRole('button',{name:'Aturan',exact:true}).click();await expect(maxUnit).toHaveValue('day');await expect(profileForm.locator('input[name="leadMax"]')).toHaveValue('45');await expect(minUnit).toHaveValue('hour');await expect(profileForm.locator('input[name="leadMin"]')).toHaveValue('2');await profileForm.getByRole('button',{name:'Jam buka',exact:true}).click();await expect(profileForm.getByText('Jumat, 22:00 – Sabtu, 02:00 · 4 jam',{exact:true})).toBeVisible();await expect(profileForm.getByLabel('Tutup pada hari berikutnya')).toHaveCount(0);
 await profileForm.getByRole('button',{name:'Atur beberapa hari sekaligus'}).click();const bulk=owner.getByRole('dialog',{name:'Atur beberapa hari'});await bulk.getByLabel('Selasa',{exact:true}).check();await bulk.getByRole('button',{name:'Terapkan jadwal'}).click();await expect(profileForm.getByText('Selasa, 09:00 – 17:00 · 8 jam',{exact:true})).toBeVisible();
 await profileForm.getByRole('button',{name:'Salin jadwal'}).click();const copy=owner.getByRole('dialog',{name:'Salin jadwal'});await copy.getByLabel('Hari sumber').selectOption('5');await copy.getByLabel('Minggu',{exact:true}).check();await copy.getByRole('button',{name:'Terapkan jadwal'}).click();await expect(profileForm.getByText('Minggu, 22:00 – Senin, 02:00 · 4 jam',{exact:true})).toBeVisible();
 await owner.goto('/dashboard');await expect(setup.locator('li').filter({hasText:'Lengkapi profil dan jadwal usaha'})).toContainText('Selesai');
 const created=await owner.request.post('/api/catalog',{headers:{Origin:origin},data:{action:'resource',data:{name:'Studio',kind:'exclusive',capacity:1}}});expect(created.ok()).toBe(true);
 await owner.reload();await expect(setup.locator('li').filter({hasText:'Tambahkan sumber daya aktif'})).toContainText('Selesai');
 await owner.goto('/dashboard?bagian=layanan');await owner.getByRole('button',{name:'Tambah',exact:false}).click();
 const wizard=owner.getByRole('dialog',{name:'Tambah layanan'});await expect(wizard).toBeVisible();await wizard.getByLabel('Nama layanan').fill('Studio reguler');await expect(wizard.getByText('Data tambahan pengunjung',{exact:true})).toHaveCount(0);await wizard.getByRole('button',{name:'Tutup',exact:true}).click();await expect(owner.getByRole('dialog',{name:'Buang perubahan?'})).toBeVisible();await owner.getByRole('dialog',{name:'Buang perubahan?'}).getByRole('button',{name:'Batal',exact:true}).click();await expect(wizard.getByLabel('Nama layanan')).toHaveValue('Studio reguler');await wizard.getByRole('button',{name:'2. Ketersediaan'}).click();await wizard.getByLabel('Studio',{exact:true}).check();await expect(wizard.getByRole('button',{name:'Fleksibel',exact:true})).toHaveCount(0);await expect(wizard.getByLabel('Maksimum',{exact:true})).toHaveCount(0);await expect(wizard.getByRole('combobox',{name:'Durasi reservasi',exact:true})).toHaveValue('30');const serviceViewport=owner.viewportSize();for(const width of [320,390,1440]){await owner.setViewportSize({width,height:844});const rect=await wizard.boundingBox();expect(rect.width).toBeLessThanOrEqual(width);expect(await wizard.locator('.booking-service-content').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);await expect(wizard.getByRole('button',{name:'Lanjutkan',exact:true})).toBeInViewport();}if(serviceViewport)await owner.setViewportSize(serviceViewport);await wizard.getByRole('button',{name:'4. Aturan reservasi'}).click();await wizard.getByRole('button',{name:'Simpan layanan'}).click();await expect(wizard).not.toBeVisible();await expect(owner.getByRole('heading',{name:'Studio reguler'})).toBeVisible();
 for(const width of [320,390,1440]){
  await owner.setViewportSize({width,height:844});
  await owner.goto('/dashboard?bagian=sumber-daya');
  const resourceCard=owner.locator('.booking-work-card').filter({has:owner.getByRole('heading',{name:'Studio',exact:true})});
  await expect(resourceCard.locator('.booking-action-menu')).toHaveCount(0);
  const resourceActions=resourceCard.locator('.booking-master-actions button');
  await expect(resourceActions).toHaveCount(2);
  const geometry=await resourceActions.evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {width:r.width,height:r.height,y:r.y};}));
  expect(Math.abs(geometry[0].width-geometry[1].width)).toBeLessThanOrEqual(1);
  expect(Math.abs(geometry[0].height-geometry[1].height)).toBeLessThanOrEqual(1);
  expect(Math.abs(geometry[0].y-geometry[1].y)).toBeLessThanOrEqual(1);
  await resourceCard.getByRole('button',{name:'Nonaktifkan',exact:true}).click();
  const resourceConfirm=owner.getByRole('dialog',{name:'Nonaktifkan Studio?',exact:true});
  await expect(resourceConfirm).toBeVisible();await expect(resourceConfirm.getByText('Studio',{exact:true})).toBeVisible();
  await expect(resourceConfirm.getByRole('alert')).toContainText('Layanan tanpa pengganti');
  await expect(resourceConfirm.getByRole('button',{name:'Nonaktifkan sumber daya'})).toHaveCount(0);
  await resourceConfirm.getByRole('button',{name:'Tutup',exact:true}).click();
  await expect(resourceCard.locator('.booking-work-status')).toHaveText('Aktif');
  await owner.goto('/dashboard?bagian=layanan');
  const serviceCard=owner.locator('.booking-work-card').filter({has:owner.getByRole('heading',{name:'Studio reguler',exact:true})});
  await expect(serviceCard.locator('.booking-action-menu')).toHaveCount(0);
  await serviceCard.getByRole('button',{name:'Nonaktifkan',exact:true}).click();
  const serviceConfirm=owner.getByRole('dialog',{name:'Nonaktifkan Studio reguler?',exact:true});
  await expect(serviceConfirm.getByRole('heading',{name:'Nonaktifkan Studio reguler?',exact:true})).toBeVisible();
  await serviceConfirm.getByRole('button',{name:'Batal',exact:true}).click();
  await expect(serviceCard.locator('.booking-work-status')).toHaveText('Aktif');
  await owner.goto('/dashboard?bagian=pembayaran');
  const qr=owner.getByRole('link',{name:'Atur QRIS'});
  await expect(qr).toHaveCSS('color','rgb(120, 86, 184)');
  await expect(qr).toHaveCSS('background-color','rgb(255, 255, 255)');
  await owner.goto('/dashboard?bagian=usaha');
  await owner.getByRole('button',{name:'Jam buka',exact:true}).click();
  const addSchedule=owner.getByRole('button',{name:'+ Tambah jadwal',exact:true});
  await expect(addSchedule).toHaveCSS('color','rgb(120, 86, 184)');
  await expect(addSchedule).toHaveCSS('background-color','rgb(255, 255, 255)');
  // Geometry regression: centered day/add controls, and equal-height paired rule inputs.
  const scheduleGeometry=await owner.locator('.booking-week-row').evaluateAll(rows=>rows.map(row=>{
   const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,cx:r.x+r.width/2,cy:r.y+r.height/2};};
   const button=row.querySelector('.booking-week-add'),closed=row.querySelector('.booking-week-closed');
   return {button:rect(button),icon:rect(button.querySelector('svg')),day:rect(row.querySelector('.booking-week-day')),closed:closed?rect(closed):null,actions:[...row.querySelectorAll('.booking-week-actions button')].map(rect)};
  }));
  expect(scheduleGeometry).toHaveLength(7);
  expect(scheduleGeometry.some(r=>r.closed)).toBe(true);
  for(const r of scheduleGeometry){
   expect(Math.abs(r.button.cx-r.icon.cx)).toBeLessThanOrEqual(1);
   expect(Math.abs(r.button.cy-r.icon.cy)).toBeLessThanOrEqual(1);
   expect(Math.abs(r.button.cy-r.day.cy)).toBeLessThanOrEqual(1);
   expect(Math.abs(r.button.w-r.button.h)).toBeLessThanOrEqual(1);
   if(r.closed)expect(Math.abs(r.closed.cy-r.day.cy)).toBeLessThanOrEqual(1);
   expect(r.actions.every(a=>a.h>=44)).toBe(true);
  }
  await owner.getByRole('button',{name:'Aturan',exact:true}).click();
  const ruleGeometry=await owner.locator('.booking-profile-lead .booking-profile-times').evaluateAll(rows=>rows.map(row=>[...row.querySelectorAll('input,select')].map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};})));
  expect(ruleGeometry).toHaveLength(ruleLabels.length);
  for(const [a,b] of ruleGeometry){
   expect(Math.abs(a.y-b.y)).toBeLessThanOrEqual(1);
   expect(Math.abs(a.h-b.h)).toBeLessThanOrEqual(1);
   expect(a.h).toBeGreaterThanOrEqual(44);
   expect(b.x+b.w).toBeLessThanOrEqual(width);
  }
  expect(await owner.locator('.booking-profile-footer').evaluate(n=>getComputedStyle(n).position)).toBe('static');
  expect(await owner.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);


  await owner.goto('/dashboard?bagian=laporan');
  const reportFixture={title:'Laporan operasional',from:'1 Des 2026',to:'2 Des 2026',timezone:'Asia/Jakarta',summary:[['Total reservasi',0],['Selesai',0],['Hadir',0],['Tidak hadir',0],['Dibatalkan',0]],columns:['Nomor','Jadwal mulai','Jadwal selesai','Pengunjung','WhatsApp','Layanan','Sumber daya','Peserta','Status','Sumber'],rows:[]};
  await owner.route('**/api/reports',route=>route.fulfill({json:reportFixture}));
  await owner.reload();
  await expect(owner.getByText('Tidak ada data pada periode ini.')).toBeVisible();
  await expect(owner.locator('.booking-report-table')).toHaveCount(0);
  await owner.getByRole('button',{name:'Filter lanjutan'}).click();
  const filterDialog=owner.getByRole('dialog',{name:'Filter laporan'});
  await expect(filterDialog).toBeVisible();
  const fields=filterDialog.locator('.booking-report-grid input,.booking-report-grid select');
  await expect(fields).toHaveCount(5);
  const bounds=await fields.evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};}));
  expect(bounds.every(b=>b.height>=44&&b.x>=0&&b.x+b.width<=width)).toBe(true);
  await filterDialog.getByRole('button',{name:'Tutup'}).click();
  await expect(owner.getByRole('button',{name:'Hari ini',exact:true})).toHaveAttribute('aria-pressed','true');
  await owner.unroute('**/api/reports');
  await owner.route('**/api/reports',route=>route.fulfill({json:{...reportFixture,rows:Array.from({length:11},(_,i)=>['Nomor-'+i,'1 Des 2026, 10.00','1 Des 2026, 11.00','Pengunjung contoh','081234567890','Studio','Ruangan',2,'Terkonfirmasi','public'])}}));
  await owner.getByRole('button',{name:'Bulan ini',exact:true}).click();
  await expect(owner.getByRole('button',{name:'Hari ini',exact:true})).toHaveAttribute('aria-pressed','false');
  await expect(owner.getByRole('button',{name:'Bulan ini',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(owner.getByRole('button',{name:'Unduh Excel'})).toBeEnabled();
  if(width<704){
   await expect(owner.locator('.booking-report-row')).toHaveCount(10);
   await expect(owner.locator('.booking-report-row').first()).toBeVisible();
   await expect(owner.locator('.booking-report-table')).not.toBeVisible();
  }else{
   await expect(owner.locator('.booking-report-table')).toBeVisible();
   await expect(owner.locator('.booking-report-table tbody tr')).toHaveCount(10);
   await expect(owner.locator('.booking-report-table th').first()).toHaveCSS('white-space','nowrap');
  }
  await owner.getByRole('button',{name:'Berikutnya',exact:true}).click();
  await expect(owner.getByText('11–11 dari 11 baris pratinjau')).toBeVisible();
  expect(await owner.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await owner.unroute('**/api/reports');
  await owner.goto('/dashboard?bagian=operasional');
  await expect(owner.locator('.booking-precision-reservation-actions button')).toHaveCount(2);
  const overviewHeading=await owner.locator('.booking-reservation-overview>.booking-work-card-head').boundingBox();
  const overviewActions=await owner.locator('.booking-precision-reservation-actions').boundingBox();
  const overviewStats=await owner.locator('.booking-reservation-overview>.booking-work-stats').boundingBox();
  expect(overviewHeading).not.toBeNull();expect(overviewActions).not.toBeNull();expect(overviewStats).not.toBeNull();
  if(width===320||width===1440)await owner.screenshot({path:test.info().outputPath('owner-reservations-'+width+'.png'),fullPage:true,animations:'disabled'});
  if(width<=704){
   const first=await owner.locator('.booking-reservation-overview .booking-work-stats article').nth(0).boundingBox();
   const second=await owner.locator('.booking-reservation-overview .booking-work-stats article').nth(1).boundingBox();
   expect(second.x).toBeGreaterThan(first.x);
  }
  if(width>=1024){expect(overviewActions.x).toBeGreaterThan(overviewHeading.x);expect(overviewStats.y).toBeGreaterThan(overviewActions.y);}
  else expect(overviewActions.y).toBeGreaterThan(overviewStats.y);
  const operationalActions=await owner.locator('.booking-precision-reservation-actions button').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {w:r.width,h:r.height,y:r.y};}));
  expect(operationalActions).toHaveLength(2);
  expect(Math.abs(operationalActions[0].w-operationalActions[1].w)).toBeLessThanOrEqual(1);
  expect(Math.abs(operationalActions[0].h-operationalActions[1].h)).toBeLessThanOrEqual(1);
  expect(Math.abs(operationalActions[0].y-operationalActions[1].y)).toBeLessThanOrEqual(1);
  await owner.getByRole('button',{name:'Check-in QR',exact:true}).click();
  const checkin=owner.getByRole('dialog',{name:'Check-in QR'});
  await expect(checkin).toBeVisible();
  const camera=checkin.locator('.booking-scanner-frame');
  await expect(camera).toBeVisible();
  const frame=await camera.boundingBox();expect(frame.height).toBeLessThanOrEqual(300.5);
  await checkin.getByRole('button',{name:'Kode / USB'}).click();
  await expect(camera).toHaveCount(0);
  await expect(checkin.getByRole('button',{name:'Validasi kode'})).toBeDisabled();
  await checkin.getByLabel('Kode QR / scanner USB').fill('a'.repeat(43));
  await expect(checkin.getByRole('button',{name:'Validasi kode'})).toBeEnabled();
  await checkin.getByRole('button',{name:'Tutup'}).click();
  await expect(checkin).toHaveCount(0);
  await owner.goto('/dashboard?bagian=jadwal');
  await expect(owner.getByRole('button',{name:'Bulan sebelumnya'})).toBeVisible();
  await expect(owner.getByRole('button',{name:'Bulan berikutnya'})).toBeVisible();
  await owner.getByRole('button',{name:'Sesi terjadwal',exact:true}).click();
  await owner.getByRole('button',{name:'Buat sesi',exact:true}).click();
  const sessionModal=owner.getByRole('dialog',{name:'Buat sesi',exact:true});
  await expect(sessionModal).toBeVisible();
  await expect(sessionModal.locator('select').first()).toHaveCSS('height','48px');
  await sessionModal.getByRole('button',{name:'Batal',exact:true}).click();
  await expect(sessionModal).toHaveCount(0);
  await owner.goto('/dashboard?bagian=media');
  await owner.getByRole('button',{name:'Unggah gambar',exact:true}).click();
  const uploadModal=owner.getByRole('dialog',{name:'Unggah gambar',exact:true});
  await expect(uploadModal).toBeVisible();
  await expect(uploadModal.locator('input[type=file]')).toBeVisible();
  await expect(uploadModal.locator('select').first()).toHaveCSS('height','48px');
  await uploadModal.getByRole('button',{name:'Batal',exact:true}).click();
  await expect(uploadModal).toHaveCount(0);

  expect(await owner.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 }
 await owner.goto('/dashboard?bagian=jadwal');await expect(owner.getByRole('heading',{name:'Kalender operasional'})).toBeVisible();await owner.getByRole('button',{name:'Sesi terjadwal',exact:true}).click();await expect(owner.getByRole('heading',{name:'Kalender operasional'})).toBeVisible();
 await owner.getByRole('button',{name:'Blok jadwal',exact:true}).click();
 const blockStart=new Date(Math.ceil((Date.now()+2*86400000)/60000)*60000);
 const blockEnd=new Date(+blockStart+3600000);
 const blockFixture=await owner.evaluate(async ({start,end})=>{
  const r=await fetch('/api/catalog',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'block',data:{resourceId:null,start,end,reason:'Uji buka blokir'}})});
  return {ok:r.ok,body:await r.json()};
 },{start:blockStart.toISOString(),end:blockEnd.toISOString()});
 expect(blockFixture.ok).toBe(true);
 await owner.reload();
 const blockCard=owner.locator('.booking-work-card').filter({has:owner.getByRole('heading',{name:'Uji buka blokir',exact:true})});
 for(const width of [320,390,1440]){
  await owner.setViewportSize({width,height:844});
  await blockCard.getByRole('button',{name:'Buka blokir',exact:true}).click();
  const confirm=owner.getByRole('dialog',{name:'Buka blokir jadwal?'});
  await expect(confirm).toBeVisible();
  await expect(confirm.getByText('Uji buka blokir',{exact:true})).toBeVisible();
  await expect(confirm.getByText('Seluruh usaha',{exact:true})).toBeVisible();
  await expect(confirm.getByRole('button',{name:'Batal'})).toBeFocused();
  await confirm.getByRole('button',{name:'Batal'}).click();
  await expect(blockCard).toBeVisible();
 }
 await blockCard.getByRole('button',{name:'Buka blokir',exact:true}).click();
 await owner.getByRole('dialog',{name:'Buka blokir jadwal?'}).getByRole('button',{name:'Buka blokir',exact:true}).click();
 await expect(blockCard).toHaveCount(0);
 await owner.goto('/dashboard?bagian=staf');
 const staffName='uji-staf-'+Date.now();
 const staffFixture=await owner.evaluate(async username=>{
  const r=await fetch('/api/catalog',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'staff_create',username})});
  return r.ok;
 },staffName);
 expect(staffFixture).toBe(true);
 await owner.reload();
 const staffCard=owner.locator('.booking-work-card').filter({has:owner.getByRole('heading',{name:staffName,exact:true})});
 for(const width of [320,390,1440]){
  await owner.setViewportSize({width,height:844});
  await expect(staffCard.locator('.booking-action-menu')).toHaveCount(0);
  await expect(staffCard.locator('.booking-master-actions button')).toHaveCount(2);
  await staffCard.getByRole('button',{name:'Reset kata sandi',exact:true}).click();
  const resetStaff=owner.getByRole('dialog',{name:'Reset kata sandi staf',exact:true});
  await expect(resetStaff.getByText(staffName,{exact:true})).toBeVisible();
  await resetStaff.getByRole('button',{name:'Batal',exact:true}).click();
  await staffCard.getByRole('button',{name:'Nonaktifkan',exact:true}).click();
  const confirm=owner.getByRole('dialog',{name:'Nonaktifkan staf?'});
  await expect(confirm).toBeVisible();
  await expect(confirm.getByText(staffName,{exact:true})).toBeVisible();
  await expect(confirm.getByText('Sesi staf dicabut. Riwayat reservasi tetap tersimpan.')).toBeVisible();
  await expect(confirm.getByRole('button',{name:'Batal'})).toBeFocused();
  await confirm.getByRole('button',{name:'Batal'}).click();
  await expect(staffCard.locator('.booking-work-status')).toHaveText('Aktif');
 }
 await staffCard.getByRole('button',{name:'Nonaktifkan',exact:true}).click();
 await owner.getByRole('dialog',{name:'Nonaktifkan staf?'}).getByRole('button',{name:'Nonaktifkan staf',exact:true}).click();
 await expect(staffCard.locator('.booking-work-status')).toHaveText('Nonaktif');
 await staffCard.getByRole('button',{name:'Aktifkan kembali',exact:true}).click();
 await owner.getByRole('dialog',{name:'Aktifkan kembali staf?'}).getByRole('button',{name:'Aktifkan staf',exact:true}).click();
 await expect(staffCard.locator('.booking-work-status')).toHaveText('Aktif');
 await owner.goto('/dashboard?bagian=publikasi');await expect(owner.getByText('Layanan siap dipesan')).toBeVisible();
 await owner.getByRole('button',{name:'Publikasikan / buka kembali',exact:true}).click();
 await owner.getByRole('dialog').getByRole('button',{name:'Publikasikan',exact:true}).click();
 await expect(owner.getByText('Pengunjung dapat membuat reservasi.',{exact:true})).toBeVisible();
 const visitor=await context.newPage();
 visitor.setDefaultTimeout(10000);
 await visitor.setViewportSize({width:390,height:844});
 await visitor.goto('/setup-'+suffix);
 const facility=visitor.getByRole('combobox',{name:'Pilihan utama'});
 await expect(facility).toHaveAttribute('required','');
 await facility.selectOption({label:'Studio'});
 await expect(facility.locator('option:checked')).toHaveText('Studio');
 const days=visitor.locator('.booking-availability-days');
 await expect(days).toHaveAttribute('aria-busy','false');
 if(await days.locator('button:enabled').count()===0){
  await visitor.getByRole('button',{name:'Bulan berikutnya'}).click();
 }
 await days.locator('button:enabled').first().click();
 await visitor.locator('.booking-live-slots button:enabled').first().click();
 await visitor.getByRole('button',{name:'Lanjutkan',exact:true}).click();
 await visitor.getByLabel('Nama',{exact:true}).fill('Pengunjung publik');
 await visitor.getByLabel('Nomor WhatsApp').fill('081234567890');
 const publicConsent=visitor.getByRole('checkbox',{name:'Saya menyetujui syarat dan ketentuan'});
 const submit=visitor.getByRole('button',{name:'Ajukan reservasi',exact:true});
 const publicTerms=visitor.getByRole('dialog',{name:'Syarat dan ketentuan'});
 await expect(publicConsent).not.toBeChecked();await expect(submit).toBeDisabled();
 await expect(visitor.locator('.booking-reservation-consent label')).toHaveText('Saya menyetujui syarat dan ketentuan.');
 await expect(visitor.locator('.booking-reservation-consent .booking-consent-link')).toHaveCount(0);
 let failQuote=true;
 await visitor.route('**/api/public/setup-'+suffix,async route=>{
  if(failQuote&&route.request().method()==='POST'&&route.request().postDataJSON().action==='quote'){
   failQuote=false;return route.fulfill({status:503,json:{error:'Uji gagal memuat ketentuan'}});
  }
  return route.continue();
 });
 await publicConsent.click();await expect(publicTerms).toBeVisible();
 await expect(publicTerms.getByRole('alert')).toContainText('Ketentuan belum dapat dimuat');
 await expect(publicTerms.getByRole('button',{name:'Setuju',exact:true})).toBeDisabled();
 await publicTerms.getByRole('button',{name:'Coba lagi',exact:true}).click();
 await expect(publicTerms.getByText('Pembatalan',{exact:true})).toBeVisible();
 await expect(publicTerms.getByRole('button',{name:'Setuju',exact:true})).toBeEnabled();
 await publicTerms.getByRole('button',{name:'Tutup',exact:true}).click();
 await expect(publicTerms).not.toBeVisible();await expect(publicConsent).not.toBeChecked();await expect(submit).toBeDisabled();
 await publicConsent.click();await expect(publicTerms).toBeVisible();
 await publicTerms.getByRole('button',{name:'Setuju',exact:true}).click();
 await expect(publicTerms).not.toBeVisible();await expect(publicConsent).toBeChecked();await expect(submit).toBeEnabled();
 await publicConsent.click();await expect(publicConsent).not.toBeChecked();await expect(submit).toBeDisabled();
 await publicConsent.click();await expect(publicTerms).toBeVisible();await visitor.keyboard.press('Escape');
 await expect(publicTerms).not.toBeVisible();await expect(publicConsent).not.toBeChecked();
 await visitor.close();await owner.goto('/dashboard');
 await send({action:'suspend',tenantId:tenant.id,state:'limited',reason:'Uji akses'});await owner.reload();await expect(setup).toHaveCount(0);
 }finally{await context.close();}
});


test('account password change has save and cancel without logging out',async({page})=>{
 const password=process.env.BOOKING_TEST_ADMIN_PASSWORD;
 expect(password,'Disposable bootstrap fixture required').toBeTruthy();
 await page.goto('/login?area=admin');await expect(page.getByRole('heading',{name:'Masuk ke akun',exact:true})).toBeVisible();
 await page.getByLabel('Email atau nama pengguna',{exact:true}).fill('fixture-admin');
 await page.getByLabel('Kata sandi',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Masuk',exact:true}).click();
 await page.waitForURL('**/dashboard?area=admin', {timeout: 30000}).catch(async ()=>{const error=await page.locator('form').getByRole('alert').textContent().catch(()=>'no alert');throw new Error('Login failed: '+error);});await expect(page).toHaveURL(/\/dashboard\?area=admin$/);
 const header=page.locator('.mumix-dashboard-bar');
 const headerTop=async()=>header.evaluate(el=>el.getBoundingClientRect().top);
 for(const width of [360,390,768,1440]){
  await page.setViewportSize({width,height:844});
  await expect(header).toBeVisible();
  await expect.poll(headerTop).toBe(0);
 }
 await page.getByLabel('Buka menu akun').click();
 await page.getByRole('link',{name:'Ganti kata sandi',exact:true}).click();
 await expect(page).toHaveURL(/\/dashboard\/change-password\?area=admin$/);
 const passwordCard=page.locator('.mumix-shared-dashboard .mumix-auth-card');
 await expect(page.getByLabel('Buka menu akun')).toBeVisible();
 for(const width of [360,390,768,1440]){
  await page.setViewportSize({width,height:844});
  await expect(page.locator('body>main')).toHaveCSS('padding-top','0px');
  await expect.poll(headerTop).toBe(0);
  await expect(passwordCard).toBeVisible();
  await page.reload();
  await expect.poll(headerTop).toBe(0);
  await expect(page.locator('body>main')).toHaveCSS('padding-top','0px');
 }
 await expect(passwordCard.getByRole('button',{name:'Simpan kata sandi',exact:true})).toBeVisible();
 await expect(passwordCard.getByRole('button',{name:'Keluar',exact:true})).toHaveCount(0);
 await expect(passwordCard.getByRole('link',{name:'Batal',exact:true})).toBeVisible();
 await passwordCard.getByRole('link',{name:'Batal',exact:true}).click();
 await page.waitForURL('**/dashboard?area=admin', {timeout: 30000}).catch(async ()=>{const error=await page.locator('form').getByRole('alert').textContent().catch(()=>'no alert');throw new Error('Login failed: '+error);});await expect(page).toHaveURL(/\/dashboard\?area=admin$/);
 await page.goto('/login?area=admin');await expect(page.getByRole('heading',{name:'Masuk ke akun',exact:true})).toHaveCount(0);
 await page.waitForURL('**/dashboard?area=admin', {timeout: 30000}).catch(async ()=>{const error=await page.locator('form').getByRole('alert').textContent().catch(()=>'no alert');throw new Error('Login failed: '+error);});await expect(page).toHaveURL(/\/dashboard\?area=admin$/);
});

test('admin reset confirmation is centered, cancellable and protects credentials and existing sessions',async({page,browser})=>{
 const password=process.env.BOOKING_TEST_ADMIN_PASSWORD,origin=process.env.BOOKING_TEST_ORIGIN;
 expect(password,'Disposable bootstrap fixture required').toBeTruthy();
 await page.setViewportSize({width:390,height:844});
 await page.goto('/login?area=admin');
 await page.getByLabel('Email atau nama pengguna',{exact:true}).fill('fixture-admin');
 await page.getByLabel('Kata sandi',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Masuk',exact:true}).click();
 await expect(page).toHaveURL(/\/dashboard\?area=admin$/);
 const suffix=crypto.randomUUID().slice(0,8),email='reset+'+suffix+'@example.test';
 const res=await page.request.post('/api/admin',{headers:{Origin:origin},data:{action:'create_owner',name:'Reset '+suffix,username:email}});
 expect(res.ok()).toBe(true);const tenant=await res.json();expect(tenant).not.toHaveProperty('credential');
 const oldContext=await browser.newContext({baseURL:origin});
 try{
  const oldOwner=await oldContext.newPage();
  await completeEmailRecovery(oldOwner,email,'setup');
  await page.goto('/dashboard?bagian=akun&area=admin');
  const reset=page.locator('form').filter({has:page.getByRole('heading',{name:'Kata sandi pelanggan',exact:true})});
  await reset.getByLabel('Pelanggan').selectOption(tenant.id);
  const dialog=page.getByRole('dialog',{name:'Konfirmasi reset kata sandi'});
  const trigger=reset.getByRole('button',{name:'Reset kata sandi',exact:true});
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(email,{exact:true})).toBeVisible();
  await expect.poll(()=>dialog.evaluate(el=>{const r=el.getBoundingClientRect();return Math.max(Math.abs(r.left+r.width/2-innerWidth/2),Math.abs(r.top+r.height/2-innerHeight/2));})).toBeLessThanOrEqual(2);
  await dialog.getByRole('button',{name:'Batal',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await trigger.click();
  await dialog.getByRole('button',{name:'Reset kata sandi',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status').filter({hasText:'Email dijadwalkan.'})).toBeVisible();
  await expect(reset.getByText('Pengiriman email kata sandi: Menunggu pengiriman',{exact:true})).toBeVisible();
  await expect(reset.getByRole('button',{name:'Kirim ulang email reset kata sandi'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Kata sandi sementara'})).toHaveCount(0);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await oldOwner.goto('/dashboard');await expect(oldOwner).toHaveURL(/\/dashboard$/);
  const sameBrowser=await page.context().newPage();
  await completeEmailRecovery(sameBrowser,email,'reset');
  const stored=await page.context().cookies();
  expect(stored.some(c=>c.name==='__Host-booking-admin-session'&&c.secure&&c.httpOnly)).toBe(true);
  expect(stored.some(c=>c.name==='__Host-booking-customer-session'&&c.secure&&c.httpOnly)).toBe(true);
  await sameBrowser.getByLabel('Buka menu akun').click();
  const [logout]=await Promise.all([
   sameBrowser.waitForResponse(response=>response.url()===origin+'/api/logout?area=customer'&&response.request().method()==='POST'),
   sameBrowser.getByRole('button',{name:'Keluar',exact:true}).click(),
  ]);
  expect(logout.ok()).toBe(true);
  await expect(sameBrowser).toHaveURL(/\/login$/);
  expect((await page.context().cookies()).some(c=>c.name==='__Host-booking-customer-session')).toBe(false);
  await page.reload();
  await expect(page).toHaveURL(/area=admin/);
  await sameBrowser.close();
  await oldOwner.goto('/dashboard');await expect(oldOwner).toHaveURL(/\/login$/);
 }finally{await oldContext.close();}
});

test('private reservation status adapts to mobile and desktop and displays relevant actions',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-01T16:05:00Z'));
 const token='a'.repeat(43),fixture={id:'1869f307-5927-4124-93bb-ad2dbe4dc76c',tenantName:'Usaha contoh',timezone:'Asia/Jakarta',service:'Full Service',customerName:'Pengunjung contoh',status:'approval_pending',start:'2026-12-02T02:00:00Z',end:'2026-12-02T02:30:00Z',holdUntil:'2026-12-01T16:35:00Z',participants:1,total:15000,upfront:0,received:0,refunded:0,allocations:[{name:'Room VIP 1'}],payments:[],proofs:[],changes:[],cancellations:[],reschedule:{enabled:false}};
 let failRefresh=false,requestCount=0;
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{if(window.__rejectCopy)throw Error('Clipboard blocked');window.__copiedValue=value;}}});
 });
 await page.route('**/api/status/'+token,route=>{requestCount++;return failRefresh?route.fulfill({status:503,json:{error:'Layanan sementara tidak tersedia'}}):route.fulfill({json:fixture});});
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844});await page.goto('/status/'+token);
  await expect(page.getByRole('heading',{name:'Menunggu persetujuan',exact:true})).toBeVisible();
  await expect(page.getByText('09:00 – 09:30 WIB')).toBeVisible();
  await expect(page.getByText('Belum ada dokumen yang tersedia.',{exact:false})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Ketentuan penting',exact:true})).toHaveCount(0);
  await expect(page.locator('.booking-policy-notice')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Ajukan pembatalan'})).toBeVisible();
  await page.getByRole('button',{name:'Ajukan pembatalan'}).click();
  await expect(page.getByLabel('Alasan pembatalan')).toBeVisible();
  await page.getByLabel('Alasan pembatalan').fill('Rencana berubah');
  await page.getByRole('button',{name:'Lanjutkan'}).click();
  const cancellationReview=page.locator('.booking-confirmation');
  await expect(cancellationReview.getByRole('heading',{name:'Ajukan pembatalan?'})).toBeVisible();
  await expect(cancellationReview.getByText('Rencana berubah',{exact:true})).toBeVisible();
  await cancellationReview.getByRole('button',{name:'Batal',exact:true}).click();
  await expect(page.getByLabel('Alasan pembatalan')).toHaveValue('Rencana berubah');
  expect(await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(n=>n.getBoundingClientRect().right>window.innerWidth+1).map(n=>[n.tagName,n.className]))).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const toast=page.locator('.booking-private-toast');
  await expect(toast).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Perbarui status',exact:true})).toHaveCount(0);
  await expect(page.getByText('Diperbarui otomatis',{exact:true})).toBeVisible();
  await expect(page.getByText(/Terakhir diperiksa/)).toBeVisible();
  await page.getByRole('button',{name:'Salin nomor',exact:true}).click();
  await expect(toast).toContainText('Nomor reservasi berhasil disalin.');
  expect(await page.evaluate(()=>window.__copiedValue)).toBe(fixture.id);
  await toast.getByRole('button',{name:'Tutup notifikasi'}).click();
  await page.getByRole('button',{name:'Salin tautan privat',exact:true}).click();
  await expect(toast).toContainText('Tautan privat berhasil disalin.');
  await toast.getByRole('button',{name:'Tutup notifikasi'}).click();
  await page.evaluate(()=>{window.__rejectCopy=true;});
  await page.getByRole('button',{name:'Salin nomor',exact:true}).click();
  await expect(toast).toContainText('Gagal menyalin nomor reservasi.');
  await toast.getByRole('button',{name:'Tutup notifikasi'}).click();

 }
 const toast=page.locator('.booking-private-toast');
 const before=requestCount;
 failRefresh=true;
 await expect(page.getByText('Pembaruan terganggu',{exact:true})).toBeVisible({timeout:10000});
 await expect(page.getByText(/Sistem akan mencoba kembali secara otomatis/)).toBeVisible();
 await expect(page.getByRole('heading',{name:'Menunggu persetujuan',exact:true})).toBeVisible();
 expect(requestCount).toBeGreaterThan(before);
 await expect(toast).toHaveCount(0);
 failRefresh=false;
 fixture.status='confirmed';fixture.confirmedAt='2026-12-01T16:00:00Z';
 await expect(page.getByRole('heading',{name:'Terkonfirmasi',exact:true})).toBeVisible({timeout:10000});
 await expect(page.getByText('Diperbarui otomatis',{exact:true})).toBeVisible();
 await expect(page.getByText(/Sistem akan mencoba kembali secara otomatis/)).toHaveCount(0);
 await expect(toast).toHaveCount(0);
});

test('visitor status distinguishes DP and full upfront payment from confirmation',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-01T16:05:00Z'));
 const token='a'.repeat(43),fixture={id:'1869f307-5927-4124-93bb-ad2dbe4dc76c',flowVersion:2,tenantName:'Usaha contoh',timezone:'Asia/Jakarta',service:'Full Service',customerName:'Pengunjung contoh',status:'held',start:'2026-12-02T02:00:00Z',end:'2026-12-02T02:30:00Z',holdUntil:'2026-12-01T16:35:00Z',participants:1,total:15000,upfront:5000,received:0,refunded:0,allocations:[],payments:[],proofs:[],changes:[],cancellations:[],reschedule:{enabled:false}};
 await page.route('**/api/status/'+token,route=>route.fulfill({json:fixture}));
 for(const upfront of [5000,15000]){
  fixture.upfront=upfront;fixture.status='held';
  await page.goto('/status/'+token);
  await expect(page.getByRole('heading',{name:'Menunggu pembayaran',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Menunggu konfirmasi',exact:true})).toHaveCount(0);
  fixture.status='proof_pending';
  await page.reload();
  await expect(page.getByRole('heading',{name:'Menunggu verifikasi',exact:true})).toBeVisible();
 }
 fixture.upfront=0;fixture.status='approval_pending';
 await page.reload();
 await expect(page.getByRole('heading',{name:'Menunggu konfirmasi',exact:true})).toBeVisible();
});

test('operator detail polling recovers without leaking modal errors or disturbing the list',async({page,browser})=>{
 test.setTimeout(60000);
 const adminPassword=process.env.BOOKING_TEST_ADMIN_PASSWORD;
 expect(adminPassword,'Disposable bootstrap fixture required').toBeTruthy();
 const origin=process.env.BOOKING_TEST_ORIGIN,suffix=crypto.randomUUID().slice(0,8),username='poll+'+suffix+'@example.test';
 await openAdmin(page);
 const send=async data=>{const r=await page.request.post('/api/admin',{headers:{Origin:origin},data});expect(r.ok()).toBe(true);return r.json();};
 const tenant=await send({action:'create_owner',name:'Polling '+suffix,username});
 const plan=await send({action:'create_package',name:'Polling '+suffix,description:'',price:1000,durationDays:30,featured:false});
 await send({action:'activate',tenantId:tenant.id,packageId:plan.id,reference:'poll-'+suffix});
 const context=await browser.newContext({baseURL:origin,viewport:{width:390,height:844}});
 try{
  const owner=await context.newPage();
  owner.setDefaultTimeout(10000);
  await completeEmailRecovery(owner,username,'setup');
  await owner.clock.setFixedTime(new Date('2026-12-01T16:05:00Z'));
  const id=crypto.randomUUID(),start='2026-12-02T02:00:00Z',end='2026-12-02T02:30:00Z';
  const item={id,name:'Pengunjung polling',status:'approval_pending',start,end,service:'Layanan polling',resources:[],total:10000,net:0};
  const detail={id,serviceId:'s',participants:1,status:item.status,customer:item.name,phone:'081234567890',service:item.service,timezone:'Asia/Jakarta',start,end,total:10000,upfront:0,balance:{received:0,refunded:0,net:0},proofs:[],refunds:[],changes:[],cancellations:[],privateToken:'a'.repeat(43),policy:{reschedule:{enabled:false}}};
  Object.assign(detail,{paymentMode:'onsite',confirmation:'manual',reservationRules:{leadMin:null,leadMax:null,holdMinutes:15,retryMinutes:15,maxRetries:2,verificationMinutes:60,approvalMinutes:60,earlyMinutes:15,lateMinutes:0},termsAccepted:null});
  let fail=false,reads=0,listReads=0,mutations=0;
  await owner.route('**/api/lifecycle',route=>{mutations++;return route.fulfill({status:409,json:{error:'Reservasi tidak dapat dibatalkan.'}});});
  await owner.addInitScript(()=>{window.__bookingHidden=false;Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>window.__bookingHidden?'hidden':'visible'});});
  await owner.route('**/api/operator',async route=>{
   if(route.request().method()==='GET')return route.fulfill({json:{tenant:{timezone:'Asia/Jakarta'},services:[],accepting:false}});
   const {action}=route.request().postDataJSON();
   if(action==='list'){listReads++;return route.fulfill({json:{items:[item],summary:{total:1,pending:1,confirmed:0,completed:0},more:false}});}
   if(action==='detail'){reads++;return fail?route.abort('failed'):route.fulfill({json:detail});}
   if(action==='attendance')return route.fulfill({status:409,json:{error:'Reservasi tidak dapat dikonfirmasi.'}});
   return route.fulfill({status:400,json:{error:'Aksi tidak didukung'}});
  });
  await owner.reload();
  for(const width of [320,360,390,430]){
   await owner.setViewportSize({width,height:844});
   const stats=owner.locator('.booking-reservation-overview .booking-work-stats article');
   await expect(stats).toHaveCount(4);
   const geometry=await stats.evaluateAll(cards=>cards.map(card=>{
    const rect=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,cy:r.y+r.height/2};};
    return {card:rect(card),icon:rect(card.querySelector('.booking-stat-icon')),number:rect(card.querySelector('strong')),label:rect(card.querySelector('small'))};
   }));
   for(const g of geometry){
    expect(g.icon.right).toBeLessThanOrEqual(g.number.left);
    expect(Math.abs(g.icon.cy-g.number.cy)).toBeLessThanOrEqual(1);
    expect(g.label.top).toBeGreaterThanOrEqual(g.icon.bottom);
    expect(Math.abs(g.card.height-geometry[0].card.height)).toBeLessThanOrEqual(1);
   }
   const card=owner.getByRole('button',{name:'Detail reservasi Pengunjung polling',exact:true});
   await expect(card).toBeVisible();
   const tile=card.locator('.booking-time-tile');
   await expect(tile.locator('strong')).toHaveText('09.00');
   await expect(tile.locator('small')).toHaveText('09.30');
   const times=await tile.evaluate(el=>[...el.children].map(n=>{const range=document.createRange();range.selectNodeContents(n);return {lines:range.getClientRects().length,fit:n.scrollWidth<=n.clientWidth,nowrap:getComputedStyle(n).whiteSpace};}));
   for(const t of times){expect(t.lines).toBe(1);expect(t.fit).toBe(true);expect(t.nowrap).toBe('nowrap');}
   await expect(card.locator('.booking-reservation-person small').last()).toHaveText('2 Des 2026');
   expect(await owner.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await owner.setViewportSize({width:390,height:844});
  await owner.getByRole('button',{name:'Detail reservasi Pengunjung polling',exact:true}).click();
  const modal=owner.locator('dialog[open]');
  await expect(modal.getByRole('heading',{name:'Pengunjung polling',exact:true})).toBeVisible();await expect(modal.getByText('Layanan polling',{exact:true})).toBeVisible();await expect(modal.getByRole('button',{name:'Check-in',exact:true})).toHaveCount(0);await expect(modal.getByRole('button',{name:'Selesaikan',exact:true})).toHaveCount(0);
  const terms=modal.locator('.booking-policy-detail');
  await terms.locator('summary').click();
  await expect(terms.getByText('Aturan saat reservasi dibuat, bukan pengaturan terbaru.')).toBeVisible();
  await expect(terms.getByText('Pemesanan',{exact:true})).toHaveCount(0);
  await expect(terms.getByText('Paling lambat',{exact:true})).toHaveCount(0);
  await expect(terms.getByText('Paling jauh',{exact:true})).toHaveCount(0);
  await expect(terms.getByText('Ketentuan disetujui',{exact:true})).toHaveCount(0);
  await expect(terms.getByText('Tidak tercatat',{exact:true})).toHaveCount(0);
  await expect(terms.locator('dl>div').filter({has:owner.getByText('Toleransi terlambat',{exact:true})}).locator('dd')).toHaveText('0 menit');
  await modal.getByRole('button',{name:'Tutup',exact:true}).click();
  Object.assign(detail,{reservationRules:{...detail.reservationRules,leadMin:0,leadMax:1440},termsAccepted:true});
  await owner.getByRole('button',{name:'Detail reservasi Pengunjung polling',exact:true}).click();
  await terms.locator('summary').click();
  await expect(terms.locator('dl>div').filter({has:owner.getByText('Paling lambat',{exact:true})}).locator('dd')).toHaveText('0 menit sebelum jadwal');
  await expect(terms.locator('dl>div').filter({has:owner.getByText('Paling jauh',{exact:true})}).locator('dd')).toHaveText('1 hari ke depan');
  await expect(terms.getByText('Disetujui',{exact:true})).toBeVisible();
  for(const width of [320,360,390,430,1440]){
   await owner.setViewportSize({width,height:844});
   const facts=await terms.locator('dt').evaluateAll(nodes=>nodes.map(n=>{
    const range=document.createRange();range.selectNodeContents(n);
    const rect=range.getBoundingClientRect(),row=n.parentElement.getBoundingClientRect();
    return {lines:range.getClientRects().length,inside:rect.left>=row.left-1&&rect.right<=row.right+1,nowrap:getComputedStyle(n).whiteSpace,fit:n.scrollWidth<=n.clientWidth+1};
   }));
   expect(facts.length).toBeGreaterThan(10);
   for(const fact of facts){expect(fact.lines).toBe(1);expect(fact.inside).toBe(true);expect(fact.nowrap).toBe('nowrap');expect(fact.fit).toBe(true);}
   expect(await terms.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
  }
  await owner.setViewportSize({width:390,height:844});
  await terms.locator('summary').click();
  fail=true;
  await expect(modal.getByText(/Koneksi terganggu/)).toBeVisible({timeout:12000});
  await expect(modal.getByText(/fetch failed|failed to fetch/i)).toHaveCount(0);
  await expect(modal.getByText(/081234567890/)).toBeVisible();
  fail=false;
  await expect(modal.getByText(/Koneksi terganggu/)).toHaveCount(0,{timeout:12000});
  await modal.getByRole('button',{name:'Konfirmasi',exact:true}).click();
  await expect(modal.getByRole('alert')).toContainText('Reservasi tidak dapat dikonfirmasi.');
  await modal.getByRole('button',{name:'Tutup notifikasi'}).click();
  await expect(modal.getByRole('alert')).toHaveCount(0);
  await modal.getByRole('button',{name:'Konfirmasi',exact:true}).click();
  await expect(modal.getByRole('alert')).toContainText('Reservasi tidak dapat dikonfirmasi.');
  await modal.getByRole('button',{name:'Tutup notifikasi'}).click();
  await modal.getByText('Pembatalan dan perubahan jadwal',{exact:true}).click();
  await modal.getByRole('button',{name:'Batalkan reservasi',exact:true}).click();
  const cancelForm=modal.locator('form').filter({has:owner.getByLabel('Alasan pembatalan',{exact:true})});
  await cancelForm.getByLabel('Alasan pembatalan',{exact:true}).fill('Uji pembatalan');
  await cancelForm.getByRole('button',{name:'Lanjutkan',exact:true}).click();
  await expect(modal.getByRole('heading',{name:'Batalkan reservasi?',level:3,exact:true})).toBeVisible();
  await expect(owner.locator('dialog[open]')).toHaveCount(1);
  expect(mutations).toBe(0);
  await modal.getByRole('button',{name:'Batal',exact:true}).click();
  await expect(cancelForm.getByLabel('Alasan pembatalan',{exact:true})).toHaveValue('Uji pembatalan');
  expect(mutations).toBe(0);
  await cancelForm.getByRole('button',{name:'Lanjutkan',exact:true}).click();
  await modal.getByRole('button',{name:'Batalkan reservasi',exact:true}).click();
  await expect(modal.getByRole('alert')).toContainText('Reservasi tidak dapat dibatalkan.');
  expect(mutations).toBe(1);
  await modal.getByRole('button',{name:'Tutup',exact:true}).click();
  await expect(owner.getByText('Reservasi tidak dapat dikonfirmasi.')).toHaveCount(0);
  await expect(owner.getByText(/Koneksi terganggu/)).toHaveCount(0);
  await owner.evaluate(()=>{window.__bookingHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
  const before=listReads;
  await owner.waitForTimeout(5500);expect(listReads).toBe(before);
  await owner.evaluate(()=>{window.__bookingHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
  await expect.poll(()=>listReads,{timeout:3000}).toBeGreaterThan(before);
  expect(reads).toBeGreaterThan(1);
 }finally{await context.close();}
});

test('manual reservation uses a centered wizard, verified slots and stable retry key',async({page,browser})=>{
 test.setTimeout(60000);
 page.setDefaultTimeout(10000);
 const adminPassword=process.env.BOOKING_TEST_ADMIN_PASSWORD;
 expect(adminPassword,'Disposable bootstrap fixture required').toBeTruthy();
 const origin=process.env.BOOKING_TEST_ORIGIN,suffix=crypto.randomUUID().slice(0,8),username='manual+'+suffix+'@example.test';
 await openAdmin(page);
 const send=async data=>{const r=await page.request.post('/api/admin',{headers:{Origin:origin},data});expect(r.ok()).toBe(true);return r.json();};
 const tenant=await send({action:'create_owner',name:'Manual '+suffix,username});
 const plan=await send({action:'create_package',name:'Manual '+suffix,description:'',price:1000,durationDays:30});
 await send({action:'activate',tenantId:tenant.id,packageId:plan.id,reference:'manual-'+suffix});
 const context=await browser.newContext({baseURL:origin,viewport:{width:390,height:844}});
 try{
  const owner=await context.newPage();
  owner.setDefaultTimeout(10000);
  await completeEmailRecovery(owner,username,'setup');
  await owner.clock.setFixedTime(new Date('2026-12-01T05:00:00Z'));
  const tomorrow='2026-12-02';
  const serviceId=crypto.randomUUID(),resourceId=crypto.randomUUID(),id=crypto.randomUUID(),keys=[];
  let created=null;
  const service={id:serviceId,name:'Ruang rapat',price:75000,pricing:'hour',perParticipant:false,confirmation:'auto',paymentMode:'onsite',min:30,max:120,step:30,minParticipants:1,maxParticipants:1,bufferBefore:0,bufferAfter:0,groups:[{id:resourceId,key:'ruang',name:'Ruang A',selection:'auto',kind:'exclusive'}],sessions:[],fields:[],refundRules:[],reschedule:{enabled:false},settleBefore:'complete'};
  const data={tenant:{timezone:'Asia/Jakarta',leadMin:0,leadMax:10080,schedule:Array.from({length:7},(_,day)=>({day,start:0,end:1440})),closures:[]},services:[service],methods:[],accepting:true};
  const quote={available:true,total:75000,upfront:0,quoteHash:'a'.repeat(64)};
  await owner.route('**/api/operator',async route=>{
   if(route.request().method()==='GET')return route.fulfill({json:data});
   const {action,data:body}=route.request().postDataJSON();
   if(action==='list')return route.fulfill({json:{items:[],summary:{total:0,pending:0,confirmed:0,completed:0},more:false}});
   if(action==='dates')return route.fulfill({json:{[tomorrow]:true}});
   if(action==='slots')return route.fulfill({json:body.map((_,i)=>i===0?{available:false,error:'Jadwal tidak tersedia'}:quote)});
   if(action==='quote')return route.fulfill({json:quote});
   if(action==='book'){keys.push(body.key);created=body;return keys.length===1?route.abort('failed'):route.fulfill({status:201,json:{id,token:'a'.repeat(43)}});}
   if(action==='detail')return route.fulfill({json:{id,serviceId,participants:1,status:'confirmed',customer:created.customerName,phone:created.phone,service:service.name,timezone:'Asia/Jakarta',start:created.start,end:created.end,total:75000,upfront:0,balance:{received:0,refunded:0,net:0,refundDue:0},proofs:[],refunds:[],changes:[],cancellations:[],privateToken:'a'.repeat(43),policy:{reschedule:{enabled:false}}}});
   return route.fulfill({status:400,json:{error:'Aksi tidak didukung'}});
  });
  await owner.reload();
  await owner.getByRole('button',{name:'Kalender',exact:true}).click();
  await owner.getByRole('button',{name:'Reservasi',exact:true}).click();
  const modal=owner.getByRole('dialog',{name:'Reservasi baru',exact:true});
  await expect(modal).toBeVisible();
  for(const width of [320,390,1440]){
   await owner.setViewportSize({width,height:844});
   const box=await modal.boundingBox();expect(Math.abs(box.x+box.width/2-width/2)).toBeLessThan(3);expect(box.width).toBeLessThanOrEqual(width);
  }
  const date=modal.getByRole('button',{name:tomorrow+', tersedia',exact:true});
  await date.click();
  await expect(date).toHaveAttribute('aria-pressed','true');
  await expect(modal.getByRole('button',{name:/Tidak tersedia/}).first()).toBeDisabled();
  for(const width of [320,360,390,430,1440]){
   await owner.setViewportSize({width,height:844});
   const cards=modal.locator('.booking-manual-slots button');
   await expect(cards.first()).toBeVisible();
   const layout=await cards.evaluateAll(nodes=>nodes.map(card=>{
    const time=card.querySelector('strong'),status=card.querySelector('small'),t=time.getBoundingClientRect(),s=status.getBoundingClientRect(),c=card.getBoundingClientRect();
    return {stacked:s.top>=t.bottom-1,centered:Math.abs((t.left+t.right)/2-(s.left+s.right)/2)<=1,inside:t.left>=c.left&&t.right<=c.right&&s.left>=c.left&&s.right<=c.right,noOverflow:time.scrollWidth<=time.clientWidth+1&&status.scrollWidth<=status.clientWidth+1,oneLine:getComputedStyle(time).whiteSpace==='nowrap'&&getComputedStyle(status).whiteSpace==='nowrap'};
   }));
   expect(layout.length).toBeGreaterThan(0);
   for(const card of layout)expect(card).toEqual({stacked:true,centered:true,inside:true,noOverflow:true,oneLine:true});
  }
  await owner.setViewportSize({width:390,height:844});
  await modal.getByRole('button',{name:/Tersedia/}).filter({hasNotText:'Tidak tersedia'}).first().click();
  await modal.getByRole('button',{name:'Lanjutkan',exact:true}).click();
  await modal.getByLabel('Nama pengunjung').fill('Pengunjung manual');
  await modal.getByLabel('Nomor WhatsApp').fill('081234567890');
  await modal.getByRole('button',{name:'Tutup',exact:true}).click();
  await expect(owner.getByRole('dialog',{name:'Buang perubahan?'})).toBeVisible();
  await owner.getByRole('button',{name:'Batal',exact:true}).click();
  await expect(modal.getByLabel('Nama pengunjung')).toHaveValue('Pengunjung manual');
  const consent=modal.getByLabel('Pengunjung menyetujui syarat dan ketentuan');await expect(consent).not.toBeChecked();await modal.getByRole('button',{name:'syarat dan ketentuan',exact:true}).click();const terms=owner.getByRole('dialog',{name:'Syarat dan ketentuan'});await expect(terms).toBeVisible();await expect(terms.getByText('Pembatalan',{exact:true})).toBeVisible();await expect(terms.getByText('Ubah jadwal',{exact:true})).toBeVisible();await terms.getByRole('button',{name:'Tutup',exact:true}).click();await expect(consent).not.toBeChecked();await consent.check();await expect(terms).not.toBeVisible();
  await modal.getByRole('button',{name:'Buat reservasi',exact:true}).click();
  await expect(modal.getByRole('button',{name:'Coba lagi',exact:true})).toBeVisible();
  await modal.getByRole('button',{name:'Coba lagi',exact:true}).click();
  await expect(owner.getByRole('dialog',{name:'Detail reservasi',exact:true})).toBeVisible();
  expect(keys).toHaveLength(2);expect(keys[0]).toBe(keys[1]);
  await expect(owner.getByText('Reservasi berhasil dibuat',{exact:true})).toBeVisible();
  await owner.getByRole('dialog',{name:'Detail reservasi',exact:true}).getByRole('button',{name:'Tutup',exact:true}).click();
  await expect(owner.getByRole('button',{name:'Kalender',exact:true})).toHaveAttribute('aria-pressed','true');
 }finally{await context.close();}
});

test('direct recovery link hydrates and removes the secret fragment', async ({page}) => {
  const path = '/login/pengaturan-kata-sandi';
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

test('email konfirmasi requires a POST and customer status polling stops after completion', async ({page}) => {
 test.setTimeout(90000);
 const origin=process.env.BOOKING_TEST_ORIGIN;
 const adminPassword=process.env.BOOKING_TEST_ADMIN_PASSWORD;
 if(!adminPassword)throw Error('Disposable bootstrap fixture required');
 const api=async data=>page.request.post('/api/admin',{headers:{Origin:origin},data});
 const signIn=async (username,password,area='customer')=>page.request.post('/api/login',{
  headers:{Origin:origin},data:{username,password,area},
 });
 await page.goto('/login?area=admin');
 await page.getByLabel('Email atau nama pengguna',{exact:true}).fill('fixture-admin');
 await page.getByLabel('Kata sandi',{exact:true}).fill(adminPassword);
 await page.getByRole('button',{name:'Masuk',exact:true}).click();
 await expect(page).toHaveURL(/\/dashboard\?area=admin$/);
 const oldEmail='old+'+crypto.randomUUID()+'@example.test';
 const email='new+'+crypto.randomUUID()+'@example.test';
 const created=await api({action:'create_owner',name:'Konfirmasi email '+crypto.randomUUID().slice(0,8),username:oldEmail});
 expect(created.ok()).toBe(true);
 const tenant=await created.json();
 const customer=await page.context().newPage();
 const password=await completeEmailRecovery(customer,oldEmail,'setup');
 expect((await api({action:'change_owner_email',tenantId:tenant.id,username:oldEmail,email})).status()).toBe(200);
 expect((await signIn(email,password)).status()).toBe(401);
 expect((await signIn(oldEmail,password)).status()).toBe(200);
 let reads=0;
 page.on('request',request=>{if(request.method()==='GET'&&new URL(request.url()).pathname==='/api/admin')reads++;});
 await page.goto('/dashboard?bagian=akun&area=admin');
 const account=page.locator('form').filter({has:page.getByRole('heading',{name:'Kata sandi pelanggan',exact:true})});
 await account.getByLabel('Pelanggan').selectOption(tenant.id);
 await expect(account.getByText('Perubahan email: Menunggu konfirmasi', {exact:false})).toBeVisible();
 await page.locator('h1').click();
 const pendingReads=reads;
 await expect.poll(()=>reads,{timeout:15000}).toBeGreaterThan(pendingReads);
 const token=queuedPasswordToken(email,'email-change');
 expect((await customer.request.get('/api/password-recovery?operation=confirm-email')).status()).toBe(405);
 const confirm=await customer.goto('/login/konfirmasi-email?tujuan=email-change#'+token);
 expect(confirm?.headers()['referrer-policy']).toBe('no-referrer');
 await expect(customer.getByRole('button',{name:'Konfirmasi email',exact:true})).toBeVisible();
 expect((await signIn(email,password)).status()).toBe(401);
 await customer.getByRole('button',{name:'Konfirmasi email',exact:true}).click();
 await expect(customer).toHaveURL(/\/login\?email=changed$/);
 expect((await signIn(oldEmail,password)).status()).toBe(401);
 expect((await signIn(email,password)).status()).toBe(200);
 expect((await page.request.get('/api/admin')).status()).toBe(200);
 await page.bringToFront();
 await expect(account.getByText('Perubahan email: Berhasil dikonfirmasi', {exact:true})).toBeVisible({timeout:15000});
 const finalReads=reads;
 const timedPoll=page.waitForRequest(request=>request.method()==='GET'&&new URL(request.url()).pathname==='/api/admin',{timeout:11000});
 await expect(timedPoll).rejects.toThrow(/Timeout/);
 expect(reads).toBe(finalReads);
 expect((await page.request.post('/api/logout?area=admin',{headers:{Origin:origin}})).status()).toBe(200);
 expect((await page.request.get('/api/admin')).status()).toBe(401);
 await customer.goto('/dashboard');
 await expect(customer).toHaveURL(/\/dashboard$/);
 await customer.close();
});
