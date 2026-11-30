import {test,expect} from "@playwright/test";
for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
 test("landing navigation follows clicks and scroll at "+viewport.width+"px",async({page})=>{
  await page.setViewportSize(viewport);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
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
