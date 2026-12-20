import {test,expect} from "@playwright/test";
for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
 test("landing navigation follows clicks and scroll at "+viewport.width+"px",async({page})=>{
  await page.setViewportSize(viewport);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
  const footer=page.locator('footer.mumix-ecosystem-footer');
  const whatsapp=footer.getByRole('link',{name:'WhatsApp',exact:true});
  await expect(whatsapp).toHaveAttribute('href','https://wa.me/6288808309366');
  await expect(whatsapp).toHaveAttribute('target','_blank');
  await expect(whatsapp).toHaveAttribute('rel','noopener noreferrer');
  if ((page.viewportSize()?.width ?? 0) <= 704) {
    await expect(footer.locator('.mumix-footer-main')).toHaveCSS('align-items','center');
    await expect(footer.locator('.mumix-footer-main')).toHaveCSS('text-align','center');
    await expect(footer.locator('.mumix-footer-contacts')).toHaveCSS('justify-content','center');
  }
  const nav=page.getByRole("navigation",{name:"Navigasi utama"});
  const home=nav.getByRole("link",{name:"Beranda",exact:true});
  const packages=nav.getByRole("link",{name:"Paket",exact:true});
  await expect(home).toHaveAttribute("aria-current","page");
  await packages.click();
  await expect(packages).toHaveAttribute("aria-current","location");
  await expect(home).not.toHaveAttribute("aria-current","page");
  await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  await expect(home).toHaveAttribute("aria-current","page");
  await expect(packages).not.toHaveAttribute("aria-current","location");
  // The hash still points at packages, but the current section must follow scroll.
  await page.locator("#paket").evaluate(el=>el.scrollIntoView({behavior:"instant"}));
  await expect(packages).toHaveAttribute("aria-current","location");
  await home.click();
  await expect(home).toHaveAttribute("aria-current","page");
  await page.goto("/#paket");
  await expect(packages).toHaveAttribute("aria-current","location");
  await nav.getByRole("link",{name:"Masuk",exact:true}).click();
  await expect(nav.getByRole("link",{name:"Masuk",exact:true})).toHaveAttribute("aria-current","page");
  await expect(packages).not.toHaveAttribute("aria-current","location");
 });
}


test('Booking pricing grid fits four desktop cards and keeps responsive rows aligned', async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  // The page hydrates after load; replacing server-rendered DOM before React commits
  // it lets hydration restore the configured packages over the deterministic cards.
  await page.waitForFunction(() => {
    const grid=document.querySelector('#paket .mumix-subscription-grid');
    return Boolean(grid)&&[grid,...grid.children].every(node=>Object.keys(node).some(key=>key.startsWith('__reactFiber')));
  });
  // Use four deterministic cards, independent of the configured production packages.
  await page.locator('#paket').evaluate(section => {
    const grid=document.createElement('div');
    grid.className='mumix-subscription-grid';
    for(let i=0;i<4;i++){
      const card=document.createElement('article');
      card.className='mumix-subscription-card'+(i===1?' mumix-subscription-featured':'');
      card.innerHTML='<div class="mumix-subscription-heading"><h3>Paket '+i+'</h3></div><p class="mumix-subscription-description">'+('Deskripsi paket. '.repeat(i+1))+'</p><div class="mumix-subscription-actions"><button class="mumix-subscription-cta">Pilih paket</button></div>';
      grid.append(card);
    }
    section.replaceChildren(grid);
  });
  for(const [width,columns] of [[1440,4],[1024,2],[390,1]]){
    await page.setViewportSize({width,height:900});
    // Chromium can acknowledge a resize before the responsive grid has reflowed.
    const grid=page.locator('#paket .mumix-subscription-grid');
    await expect(grid.locator(':scope > .mumix-subscription-card')).toHaveCount(4);
    await expect.poll(()=>grid.evaluate(element=>
      getComputedStyle(element).gridTemplateColumns.split(' ').filter(track=>parseFloat(track)>0).length
    ),{message:'Visible pricing columns at '+width+'px'}).toBe(columns);
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    const rows=await grid.locator(':scope > .mumix-subscription-card').evaluateAll(cards=>cards.map(card=>{
      const box=card.getBoundingClientRect(),button=card.querySelector('.mumix-subscription-cta').getBoundingClientRect();
      return {top:Math.round(box.top),bottom:Math.round(box.bottom),button:Math.round(button.bottom)};
    }));
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map(row=>row.top)).size).toBe(4/columns);
    for(let i=0;i<rows.length;i+=columns){
      const row=rows.slice(i,i+columns);
      expect(new Set(row.map(card=>card.bottom)).size).toBe(1);
      // Featured card has a one-pixel thicker border.
      expect(Math.max(...row.map(card=>card.button))-Math.min(...row.map(card=>card.button))).toBeLessThanOrEqual(1);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
