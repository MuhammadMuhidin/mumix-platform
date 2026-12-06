import { expect, type Page } from "@playwright/test";

export async function dashboardLink(page: Page, label: string) {
  // App Router may still be showing the route skeleton after a navigation.
  await expect(page.locator('.mumix-shared-dashboard[data-dashboard-product="cash"] .mumix-dashboard-bar')).toBeVisible();
  const subnav = page.getByRole("navigation", { name: "Bagian iuran" });
  const invoice = label === "Tagihan dan tunggakan";
  if (invoice && await subnav.isVisible()) {
    await subnav.getByRole("link", { name: "Tagihan", exact: true }).click();
    return;
  }

  const customer = new URL(page.url()).pathname.startsWith("/dashboard");
  const name = label === "Cashflow" ? "Arus Kas"
    : customer && (label === "Iuran" || invoice) ? "Iuran & tagihan"
    : label === "Verifikasi" ? "Verifikasi bukti" : label;
  const trigger = page.getByRole("button", { name: "Buka menu", exact: true });
  if (await page.evaluate(() => matchMedia("(max-width: 44rem)").matches)) {
    await expect(trigger).toBeVisible();
    await trigger.click();
    const drawer = page.getByRole("dialog", { name: "Menu utama" });
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveCSS("border-radius", "0px");
    await expect.poll(async () => Math.abs((await drawer.boundingBox())?.x ?? 999)).toBeLessThan(1);
    await expect.poll(async () => Math.abs((await drawer.boundingBox())?.y ?? 999)).toBeLessThan(1);
    await drawer.getByRole("link", { name, exact: true }).click();
    await expect(drawer).toBeHidden();
  } else {
    const link = page.locator(".mumix-dashboard-side").getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    await link.click();
  }

  if (customer && invoice) {
    await subnav.getByRole("link", { name: "Tagihan", exact: true }).click();
  }
}
