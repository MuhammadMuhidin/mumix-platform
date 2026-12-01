import {test,expect} from '@playwright/test';
for(const route of ['/login']) for(const width of [360,390,1440]) test('password reveal keeps geometry '+route+' '+width,async ({page}) => {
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


for (const width of [360,390,1440]) test('Order change-password uses the same field and icon style as login '+width,async({page})=>{
 const user=process.env.E2E_ADMIN_USERNAME, secret=process.env.E2E_ADMIN_PASSWORD;
 test.skip(!user||!secret,'Disposable admin fixture required');
 await page.setViewportSize({width,height:844});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/login');
 const readStyle=async(label:string)=>{
  const field=page.getByLabel(label,{exact:true});
  const control=page.locator('.mumix-password-field').filter({has:field});
  const toggle=control.locator('.mumix-password-toggle');
  await expect(field).toBeVisible();
  await expect(toggle).toBeVisible();
  return control.evaluate(el=>{
   const input=el.querySelector('input')!,button=el.querySelector('button')!,svg=button.querySelector('svg')!;
   const i=getComputedStyle(input),b=getComputedStyle(button),s=getComputedStyle(svg);
   return {input:[i.height,i.padding,i.borderRadius,i.borderColor,i.backgroundColor,i.fontSize,i.lineHeight],toggle:[b.position,b.width,b.height,b.padding,b.borderRadius,b.backgroundColor,b.color,b.borderTopWidth],icon:[s.width,s.height]};
  });
 };
 const expected=await readStyle('Kata sandi');
 expect(expected.input[0]).toBe('48px');
 expect(expected.toggle.slice(0,3)).toEqual(['absolute','44px','44px']);
 expect(expected.icon).toEqual(['18px','18px']);
 await page.getByLabel('Nama pengguna',{exact:true}).fill(user!);
 await page.getByLabel('Kata sandi',{exact:true}).fill(secret!);
 await page.getByRole('button',{name:'Masuk',exact:true}).click();
 await expect(page).toHaveURL(/\/admin(?:[/?]|$)/);
 await page.getByLabel('Buka menu akun').click();
 await page.getByRole('link',{name:'Ganti kata sandi',exact:true}).click();
 await expect(page).toHaveURL(/\/change-password$/);
 await expect(page.locator('.mumix-shared-dashboard .mumix-auth-card')).toBeVisible();
 await expect(page.getByLabel('Buka menu akun')).toBeVisible();
 for(const label of ['Kata sandi saat ini','Kata sandi baru','Ulangi kata sandi']){
  expect(await readStyle(label)).toEqual(expected);
  const field=page.getByLabel(label,{exact:true});
  const toggle=page.locator('.mumix-password-field').filter({has:field}).locator('.mumix-password-toggle');
  await field.fill('fixture-password-123!');
  const before=await field.boundingBox(), iconBefore=await toggle.boundingBox();
  await toggle.click();
  await expect(field).toHaveAttribute('type','text');
  await expect(field).toHaveValue('fixture-password-123!');
  expect(await field.boundingBox()).toEqual(before);
  expect(await toggle.boundingBox()).toEqual(iconBefore);
  await toggle.click();
  await expect(field).toHaveAttribute('type','password');
  expect(await field.boundingBox()).toEqual(before);
 }
 await expect(page).toHaveURL(/\/change-password$/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 const passwordCard=page.locator('.mumix-auth-card');
 await expect(passwordCard.getByRole('button',{name:'Simpan kata sandi',exact:true})).toBeVisible();
 await expect(passwordCard.getByRole('button',{name:'Keluar',exact:true})).toHaveCount(0);
 await expect(passwordCard.getByRole('link',{name:'Batal',exact:true})).toBeVisible();
 await passwordCard.getByRole('link',{name:'Batal',exact:true}).click();
 await expect(page).toHaveURL(/\/admin$/);
 await page.goto('/login');
 await expect(page).toHaveURL(/\/admin$/);
});
