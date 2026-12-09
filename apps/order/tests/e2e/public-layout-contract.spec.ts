import { test, expect } from "@playwright/test";
import { button, noOverflow, viewports } from "./support";

test("public pages fit all supported viewport sizes", async ({ page }) => {
  for (const size of viewports) {
    await page.setViewportSize(size);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Pesan dari meja");
    await noOverflow(page);
    await page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Paket", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Paket langganan" })).toBeInViewport();
    await page.goto("/login");
    await expect(button(page, "Masuk")).toBeVisible();
    await noOverflow(page);
  }
});

for (const width of [390, 1440]) {
  test("canonical public layout and login card at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.locator('.hero a[href^="https://wa.me/"]')).toHaveCount(0);
    // The current landing contains the minimal ecosystem footer, not a workspace footer.
    const footer = page.locator("footer.mumix-ecosystem-footer");
    await expect(footer).toHaveCount(1);
    await expect(footer).toBeVisible();
    await expect(footer.getByRole('link')).toHaveCount(3);
    await expect(footer.getByRole('link', {name:/^© 2022–\d{4} MUMIX$/})).toHaveAttribute('href','https://www.mumix.biz.id/');
    await expect(footer.getByRole('link', {name:'WhatsApp',exact:true})).toHaveAttribute('href','https://wa.me/6288808309366');
    await expect(footer.getByRole('link', {name:'WhatsApp',exact:true})).toHaveAttribute('target','_blank');
    await expect(footer.getByRole('link', {name:'WhatsApp',exact:true})).toHaveAttribute('rel','noopener noreferrer');
    await expect(footer.getByRole('link', {name:'Email',exact:true})).toHaveAttribute('href','mailto:dummy.porpose@gmail.com');
    await expect(footer).not.toContainText('+6288808309366');
    await expect(footer).not.toContainText('dummy.porpose@gmail.com');
    await expect(footer.locator('.mumix-footer-copyright')).toHaveText(/^© 2022–\d{4} MUMIX$/);
    if ((page.viewportSize()?.width ?? 0) <= 704) {
      await expect(footer.locator('.mumix-footer-main')).toHaveCSS('align-items','center');
      await expect(footer.locator('.mumix-footer-main')).toHaveCSS('text-align','center');
      await expect(footer.locator('.mumix-footer-contacts')).toHaveCSS('justify-content','center');
    }
    await expect(page.locator("main footer:not(.mumix-ecosystem-footer)")).toHaveCount(0);
    await expect(page.locator("body > .mumix-work-footer")).not.toBeVisible();
    await expect(page.getByRole("heading", { name: "Pertanyaan umum", exact: true })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Navigasi utama" });
    await expect(nav.getByRole("link")).toHaveCount(3);
    await expect(page.locator('a[href="#paket"],a[href="/#paket"]')).toHaveCount(1);
    await expect(nav.getByRole("link", { name: "Beranda", exact: true })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Paket", exact: true }).click();
    await expect(nav.getByRole("link", { name: "Paket", exact: true })).toHaveAttribute("aria-current", "location");
    if (width === 390) {
      const box = await nav.boundingBox();
      if (!box) throw new Error("Mobile nav missing");
      expect(box.x).toBeGreaterThan(0);
      expect(box.x + box.width).toBeLessThan(width);
      expect(box.y + box.height).toBeLessThan(844);
      await expect(nav).toHaveCSS("position", "fixed");
      await expect(nav.locator("svg").first()).toBeVisible();
    }
    await nav.getByRole("link", { name: "Masuk", exact: true }).click();
    const card = page.locator(".mumix-auth-card");
    await expect(card.getByRole("heading", { name: "Masuk ke akun", exact: true })).toBeVisible();
    await expect(card.locator(".mumix-auth-icon svg")).toBeVisible();
    await expect(card.getByRole("button", { name: "Masuk", exact: true })).toBeVisible();
    await expect(page.getByText(/Powered by/i)).not.toBeVisible();
    await expect(page.locator("footer.mumix-ecosystem-footer")).toHaveCount(0);
    await noOverflow(page);
    const bounds = await card.boundingBox();
    if (!bounds) throw new Error("Login card missing");
    expect(bounds.width).toBeLessThanOrEqual(431);
  });
}
