import { expect, type Page } from "@playwright/test";

export async function dashboardLink(page: Page, label: string) {
  const trigger = page.getByRole("button", { name: "Buka menu", exact: true });
  const mobile = await trigger.isVisible();
  if (mobile) {
    await trigger.click();
    const drawer = page.getByRole("dialog", { name: "Menu utama" });
    await expect(drawer).toBeVisible();
    await drawer.getByRole("link", { name: label, exact: true }).click();
    await expect(drawer).toBeHidden();
  } else {
    await page.locator(".mumix-dashboard-side").getByRole("link", { name: label, exact: true }).click();
  }
}
