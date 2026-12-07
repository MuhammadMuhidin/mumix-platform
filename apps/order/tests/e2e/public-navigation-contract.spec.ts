import { test, expect } from "@playwright/test";

for (const width of [390, 1440]) {
  test("public navigation tracks visible sections and login at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Navigasi utama" });
    const home = nav.getByRole("link", { name: "Beranda", exact: true });
    const packages = nav.getByRole("link", { name: "Paket", exact: true });
    const login = nav.getByRole("link", { name: "Masuk", exact: true });
    await expect(home).toHaveAttribute("aria-current", "page");
    await packages.click();
    await expect(packages).toHaveAttribute("aria-current", "location");
    await expect(home).not.toHaveAttribute("aria-current", "page");
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect(home).toHaveAttribute("aria-current", "page");
    await expect(packages).not.toHaveAttribute("aria-current", "location");
    await page.locator("#paket").evaluate(el => el.scrollIntoView({ behavior: "instant" }));
    await expect(packages).toHaveAttribute("aria-current", "location");
    await home.click();
    await expect(home).toHaveAttribute("aria-current", "page");
    await page.goto("/#paket");
    await expect(packages).toHaveAttribute("aria-current", "location");
    await login.click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(login).toHaveAttribute("aria-current", "page");
    await expect(packages).not.toHaveAttribute("aria-current", "location");
    await expect(page.getByRole("heading", { name: "Masuk ke akun" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
