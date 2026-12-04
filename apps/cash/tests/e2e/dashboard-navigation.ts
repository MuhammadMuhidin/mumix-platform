import { expect, type Page } from "@playwright/test";

export async function dashboardLink(page: Page, label: string) {
  if (label === "Tagihan dan tunggakan" && /\/dashboard\/(contributions|rates|invoices)$/.test(new URL(page.url()).pathname)) {
    await page.getByRole("navigation", { name: "Bagian iuran" }).getByRole("link", { name: "Tagihan", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/invoices$/);
    return;
  }
  const name = label === "Cashflow" ? "Arus Kas" : label === "Iuran" ? "Iuran & tagihan" : label === "Verifikasi" ? "Verifikasi bukti" : label;
  const trigger = page.getByRole("button", { name: "Buka menu", exact: true });
  const mobile = await trigger.isVisible();
  if (mobile) {
    await trigger.click();
    const drawer = page.getByRole("dialog", { name: "Menu utama" });
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveCSS("border-radius", "0px");
    await expect.poll(async () => Math.abs((await drawer.boundingBox())?.x ?? 999)).toBeLessThan(1);
    await expect.poll(async () => Math.abs((await drawer.boundingBox())?.y ?? 999)).toBeLessThan(1);
    const link = drawer.getByRole("link", { name, exact: true });
    const href = await link.getAttribute("href");
    await link.click();
    await expect(drawer).toBeHidden();
    if (href) await expect(page).toHaveURL(new URL(href, page.url()).href);
  } else {
    await expect(page.locator(".mumix-dashboard-side nav").first()).toHaveCSS("display", "flex");
    const link = page.locator(".mumix-dashboard-side").getByRole("link", { name, exact: true });
    const href = await link.getAttribute("href");
    await link.click();
    if (href) await expect(page).toHaveURL(new URL(href, page.url()).href);
  }
}
