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
      await expect(page.getByRole("link", { name: "Lihat paket langganan" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Paket langganan" })).toBeAttached();
      expect(await page.locator(".hero-sheet").evaluate((element) => getComputedStyle(element).animationName)).toBe("none");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("landing.png"), fullPage: true, animations: "disabled" });
      await page.getByRole("link", { name: "Masuk ke akun" }).click();
      await expect(page.getByRole("heading", { name: "Masuk ke akun" })).toBeVisible();
      await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Kode sekali pakai")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("login.png"), fullPage: true, animations: "disabled" });
    });
  });
}
