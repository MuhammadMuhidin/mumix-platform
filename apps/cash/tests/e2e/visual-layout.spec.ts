import { test, expect } from "@playwright/test";

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`visual layout ${viewport.width}`, () => {
    test.use({ viewport, reducedMotion: "reduce" });

    test("landing and login remain responsive and usable", async ({ page }, testInfo) => {
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("navigation", {name:"Navigasi utama"}).getByRole("link", { name: "Paket", exact:true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Paket langganan" })).toBeAttached();
      expect(await page.locator(".hero-sheet").evaluate((element) => getComputedStyle(element).animationName)).toBe("none");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("landing.png"), fullPage: true, animations: "disabled" });
      await page.getByRole("navigation", {name:"Navigasi utama"}).getByRole("link", { name: "Masuk", exact:true }).click();
      await expect(page.getByRole("heading", { name: "Masuk ke akun" })).toBeVisible();
      await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Kode sekali pakai")).not.toBeVisible();
      await expect(page.getByText("Gunakan kode aktivasi lama",{exact:true})).toHaveCount(0);
      await expect(page.getByLabel("Kata sandi", { exact: true })).toHaveAttribute("autocomplete", "current-password");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("login.png"), fullPage: true, animations: "disabled" });
      await page.getByRole("link", {name: "Lupa kata sandi?"}).click();
      await expect(page.getByRole("heading", {name: "Lupa kata sandi"})).toBeVisible();
      await expect(page.getByRole("button", {name: "Kirim tautan reset"})).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  });
}

for(const width of [390,1440])test('canonical store navigation '+width,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.goto('/');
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
 await page.setViewportSize({width,height:844});await page.goto('/login');
 const card=page.locator('.mumix-auth-card');await expect(card).toBeVisible();
 await expect(card.getByRole('heading',{name:'Masuk ke akun',exact:true})).toBeVisible();
 await expect(card.locator('.mumix-auth-icon svg')).toBeVisible();
 await expect(card.getByRole('button',{name:'Masuk',exact:true})).toBeVisible();
 await expect(page.getByText(/Powered by/i)).not.toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 const bounds=await card.boundingBox();expect(bounds?.width??0).toBeLessThanOrEqual(431);
});
