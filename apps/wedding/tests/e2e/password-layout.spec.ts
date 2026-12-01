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
