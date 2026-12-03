import { expect, test } from '@playwright/test';
for(const width of [390,1280]) for(const reducedMotion of ['no-preference','reduce'] as const){
 test('Singgasana ornament motion '+width+' '+reducedMotion,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.emulateMedia({reducedMotion});
  await page.goto('/demo/singgasana-minang');
  const enabled=await page.locator('.invitation.singgasana-minang').count();
  if(process.env.E2E_SINGGASANA_VISUAL==='1')expect(enabled,'Enable theme in disposable fixture').toBe(1);
  else test.skip(!enabled,'Enable theme in disposable fixture');
  await page.getByRole('button',{name:'Buka Undangan'}).click();
  const sections=page.locator('.invitation-open-content .invitation-section');
  expect(await sections.count()).toBeGreaterThan(5);
  for(const section of await sections.all()){
    const crown=section.locator('.royal-object--crown');
    await crown.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    expect(await section.locator('.royal-object').count()).toBeGreaterThanOrEqual(6);
    const drift=crown.locator('.royal-drift');
    if(reducedMotion==='no-preference'){
      await expect(crown).toHaveAttribute('data-royal-art-shown','true');
      await expect(section).toHaveAttribute('data-royal-active','true');
      await expect.poll(()=>drift.evaluate(el=>el.getAnimations().some(a=>a.playState==='running'))).toBe(true);
      const first=await drift.evaluate(el=>getComputedStyle(el).transform);
      await expect.poll(()=>drift.evaluate(el=>getComputedStyle(el).transform)).not.toBe(first);
    }else{
      await expect(crown).toHaveCSS('opacity','1');
      await expect(drift).toHaveCSS('animation-name','none');
    }
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 });
}
