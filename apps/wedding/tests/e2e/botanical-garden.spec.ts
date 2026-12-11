import { expect, test } from '@playwright/test';

for (const width of [320,390,430,1280]) {
  test('Botanical rooted portrait and chapter artwork at '+width+'px', async ({page},testInfo) => {
    await page.setViewportSize({width,height:844});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto('/demo/botanical');
    const theme = page.locator('.invitation.botanical');
    await expect(theme).toBeVisible();
    await expect(theme.locator('.invitation-hero-demo-photo')).toHaveCSS('opacity','1');
    await page.getByRole('button',{name:'Buka Undangan'}).click();
    const panelWidth = await page.locator('.invitation-column').evaluate(el=>el.clientWidth);
    const cards = theme.locator('.garden-person');
    await expect(cards).toHaveCount(2);
    for (const [index,card] of (await cards.all()).entries()) {
      const photo = card.locator('.garden-portrait img');
      await photo.scrollIntoViewIfNeeded();
      await expect.poll(()=>photo.evaluate((img:HTMLImageElement)=>img.complete && img.naturalWidth>0)).toBe(true);
      const flora = card.locator('.garden-portrait-flora');
      await expect(flora).toHaveCSS('pointer-events','none');
      await expect(flora.locator('.garden-leaf').first()).toHaveCSS('animation-name','none');
      const geometry = await card.evaluate(el=>{
        const frame = el.querySelector('.garden-portrait')!.getBoundingClientRect();
        const image = el.querySelector('img')!.getBoundingClientRect();
        const flower = el.querySelector('.garden-portrait-flora')!.getBoundingClientRect();
        const copy = el.querySelector('.garden-person-copy')!.getBoundingClientRect();
        return {frameLeft:frame.left,frameRight:frame.right,imageLeft:image.left,imageRight:image.right,imageBottom:image.bottom,
          flowerLeft:flower.left,flowerRight:flower.right,flowerBottom:flower.bottom,copyLeft:copy.left,copyRight:copy.right,copyTop:copy.top,
          fits:flower.left>=frame.left-1 && flower.right<=frame.right+1};
      });
      expect(geometry.fits).toBe(true);
      expect(Math.abs(geometry.flowerBottom-geometry.imageBottom)).toBeLessThanOrEqual(2);
      const overlap = index===0 ? geometry.flowerRight-geometry.imageLeft : geometry.imageRight-geometry.flowerLeft;
      expect(overlap).toBeGreaterThanOrEqual(0);
      expect(overlap).toBeLessThanOrEqual(12);
      if(panelWidth>=360) {
        if(index===0) expect(geometry.frameRight).toBeLessThanOrEqual(geometry.copyLeft+1);
        else expect(geometry.frameLeft).toBeGreaterThanOrEqual(geometry.copyRight-1);
      } else expect(geometry.imageBottom).toBeLessThanOrEqual(geometry.copyTop);
    }
    for (const section of await theme.locator('.invitation-open-content > .invitation-section').all()) {
      await expect(section.locator(':scope > .theme-atmosphere .garden-corner')).toHaveCount(4);
      await expect(section.locator(':scope > .theme-atmosphere')).toHaveCSS('pointer-events','none');
      await expect(section.locator('.garden-object--crown [data-garden-crown]')).toHaveCount(1);
      await expect(section.locator('.garden-object--hem')).toHaveCount(1);
      await expect(section.locator('[data-garden-reveal]')).toHaveCount(0);
    }
    await expect(theme.locator('.garden-gate .garden-lantern')).toBeVisible();
    if(await theme.locator('#hadiah').count()) await expect(theme.locator('.garden-gift-art .garden-gift-ribbon')).toBeVisible();
    const photos = theme.locator('.gallery-photo-trigger');
    if(await photos.count()) {
      await photos.first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if(process.env.E2E_RESPONSIVE_SCREENSHOTS==='1') {
      for(const section of await theme.locator('.invitation-open-content > .invitation-section').all()) {
        await testInfo.attach('botanical-'+((await section.getAttribute('id'))||'penutup'),{body:await section.screenshot({animations:'disabled'}),contentType:'image/png'});
      }
    }
  });
}

test('Botanical reveals once per page visit without flicker and pauses ornaments',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/demo/botanical');
  await page.evaluate(()=>{
    document.addEventListener('animationstart',event=>{
      if(event.animationName!=='BotanicalCoupleReveal' || !(event.target instanceof HTMLElement)) return;
      const el=event.target;
      el.dataset.testRevealCount=String(Number(el.dataset.testRevealCount || '0')+1);
    });
  });
  await page.getByRole('button',{name:'Buka Undangan'}).click();
  const card = page.locator('[data-garden-person="bride"]');
  const leaf = card.locator('.garden-leaf').first();
  const section = page.locator('#mempelai');
  await card.scrollIntoViewIfNeeded();
  await expect(card).toHaveAttribute('data-garden-reveal','BotanicalCoupleReveal');
  await expect(card).toHaveAttribute('data-test-reveal-count','1');
  await expect(section).toHaveAttribute('data-garden-active','true');
  await section.locator('.garden-object--top-left').scrollIntoViewIfNeeded();
  await expect(section.locator('.garden-object--top-left')).toHaveAttribute('data-garden-art-shown','true');
  await card.scrollIntoViewIfNeeded();
  await expect(leaf).toHaveCSS('animation-play-state','running');
  await expect(card).toHaveCSS('opacity','1');
  // Repeated scrolling, even after leaving a chapter, must not restart its reveal.
  await page.locator('[data-garden-person="groom"]').scrollIntoViewIfNeeded();
  await expect(section).toHaveAttribute('data-garden-active','true');
  await card.scrollIntoViewIfNeeded();
  await expect(card).toHaveAttribute('data-test-reveal-count','1');
  await expect(card).toHaveCSS('opacity','1');
  await page.locator('.experience-footer').scrollIntoViewIfNeeded();
  await expect(leaf).toHaveCSS('animation-play-state','paused');
  await expect(card).toHaveAttribute('data-garden-shown','true');
  await card.scrollIntoViewIfNeeded();
  await expect(card).toHaveAttribute('data-garden-reveal','BotanicalCoupleReveal');
  await expect(card).toHaveAttribute('data-test-reveal-count','1');
  await expect(leaf).toHaveCSS('animation-play-state','running');
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(leaf).toHaveCSS('animation-name','none');
  await expect(card).not.toHaveAttribute('data-garden-reveal',/./);
  await expect(card).toHaveCSS('opacity','1');
});

test('Botanical never fades the gallery viewing surface',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/demo/botanical');
  await page.getByRole('button',{name:'Buka Undangan'}).click();
  const gallery=page.locator('#galeri .experience-gallery');
  await gallery.scrollIntoViewIfNeeded();
  await expect(gallery).not.toHaveAttribute('data-garden-reveal',/./);
  await expect(gallery).toHaveCSS('opacity','1');
  await expect(gallery).toHaveCSS('animation-name','none');
  await expect(gallery.locator('.gallery-photo-trigger').first()).toHaveCSS('opacity','1');
});
