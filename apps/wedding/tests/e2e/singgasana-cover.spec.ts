import { expect, test } from '@playwright/test';
for(const viewport of [{width:320,height:568},{width:390,height:844},{width:430,height:932},{width:1280,height:800}]){
 test('Singgasana full cover '+viewport.width,async({page})=>{
  await page.setViewportSize(viewport);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/demo/singgasana-minang');
  const hero=page.locator('.invitation.singgasana-minang .invitation-hero');
  if(process.env.E2E_SINGGASANA_VISUAL==='1')await expect(hero).toHaveCount(1);
  else test.skip(!await hero.count(),'Enable theme in fixture');
  const image=hero.locator('.invitation-hero-demo-photo');
  await expect.poll(()=>image.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBe(true);
  await expect(image).toHaveCSS('object-fit','cover');
  await expect(hero.locator('.royal-object--crown')).toHaveCount(0);
  const h=await hero.boundingBox(), i=await image.boundingBox();
  expect(h).not.toBeNull(); expect(i).not.toBeNull();
  if(h&&i){expect(Math.abs(h.width-i.width)).toBeLessThanOrEqual(1);expect(Math.abs(h.height-i.height)).toBeLessThanOrEqual(1);}
  await expect(hero.getByRole('button',{name:'Buka Undangan'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
 });
}
