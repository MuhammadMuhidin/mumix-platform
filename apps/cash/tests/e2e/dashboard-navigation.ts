import { expect, type Page } from "@playwright/test";

export async function dashboardLink(page: Page, label: string) {
  if (label === "Tagihan dan tunggakan") {
    const nav = page.getByRole("navigation", { name: "Bagian iuran" });
    await expect(nav).toBeVisible();
    await nav.getByRole("link", { name: "Tagihan", exact: true }).click();
    return;
  }
  const trigger = page.getByRole("button", { name: "Buka menu", exact: true });
  const mobile = await page.evaluate(() => matchMedia("(max-width:44rem)").matches);
  const name = label==="Cashflow"?"Arus Kas":label==="Iuran"&&await page.locator(".cash-customer-nav").count()?"Iuran & tagihan":label==="Verifikasi"?"Verifikasi bukti":label;
  if (mobile) {
    await trigger.click();
    const drawer = page.getByRole("dialog", { name: "Menu utama" });
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveCSS("border-radius", "0px");
    await expect.poll(async () => Math.abs((await drawer.boundingBox())?.x ?? 999)).toBeLessThan(1);
    await expect.poll(async () => Math.abs((await drawer.boundingBox())?.y ?? 999)).toBeLessThan(1);
    const link = drawer.getByRole("link", { name, exact: true });
    await expect(link).toBeVisible({ timeout: 15000 });
    await link.click();
    await expect(drawer).toBeHidden();
  } else {
    const sidebar = page.locator(".mumix-dashboard-side");
    await expect(sidebar.locator("nav").first()).toHaveCSS("display", "grid");
    const rail = await sidebar.boundingBox();
    const content = await page.locator(".mumix-dashboard-content").boundingBox();
    expect(rail!.x + rail!.width).toBeLessThanOrEqual(content!.x + 1);
    const link = sidebar.getByRole("link", { name, exact: true });
    await expect(link).toBeVisible({ timeout: 15000 });
    await link.click();
  }
}
