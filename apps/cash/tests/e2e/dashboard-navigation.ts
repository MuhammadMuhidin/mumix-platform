import { expect, type Page } from "@playwright/test";

export async function dashboardLink(page: Page, label: string) {
  const trigger = page.getByRole("button", { name: "Buka menu", exact: true });
  const mobile = await trigger.isVisible();
  if (mobile) {
    await trigger.click();
    const drawer = page.getByRole("dialog", { name: "Menu utama" });
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveCSS("border-radius", "0px");
    const box = await drawer.boundingBox();
    expect(box?.x ?? 999).toBeCloseTo(0, 0);
    expect(box?.y ?? 999).toBeCloseTo(0, 0);
    await drawer.getByRole("link", { name: label, exact: true }).click();
    await expect(drawer).toBeHidden();
  } else {
    await expect(page.locator(".mumix-dashboard-side nav").first()).toHaveCSS("display", "flex");
    await page.locator(".mumix-dashboard-side").getByRole("link", { name: label, exact: true }).click();
  }
}
