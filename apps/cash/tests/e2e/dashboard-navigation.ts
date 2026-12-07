import { expect, type Page } from "@playwright/test";

export async function dashboardLink(page: Page, label: string) {
  const invoice = label === "Tagihan dan tunggakan";
  const subnav = page.getByRole("navigation", { name: "Bagian iuran" });
  if (invoice && await subnav.isVisible()) {
    await subnav.getByRole("link", {name:"Tagihan",exact:true}).click();
    await expect(page).toHaveURL(/\/dashboard\/invoices$/);
    return;
  }
  const names: Record<string,string> = {Cashflow:"Arus Kas",Iuran:"Iuran & tagihan","Tagihan dan tunggakan":"Iuran & tagihan",Verifikasi:"Verifikasi bukti"};
  const name = names[label] ?? label;
  const trigger = page.getByRole("button", { name: "Buka menu", exact: true });
  if (await page.evaluate(() => matchMedia('(max-width:44rem)').matches)) {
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
    const nav=page.locator(".mumix-dashboard-side nav").first();
    await expect(nav).toBeVisible();
    await expect(trigger).toBeHidden();
    await expect(nav).toHaveCSS("display", "flex");
    await nav.getByRole("link", { name, exact: true }).click();
  }
  if (invoice) {
    await expect(subnav).toBeVisible();
    await subnav.getByRole("link",{name:"Tagihan",exact:true}).click();
    await expect(page).toHaveURL(/\/dashboard\/invoices$/);
  }
}
