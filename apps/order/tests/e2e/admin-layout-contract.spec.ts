import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { button, loginAdmin, noOverflow, viewports } from "./support";

test("admin and owner KPI grids use two columns on mobile", async ({ page }) => {
  await page.setContent(`
    <div class="mumix-shared-dashboard"><div class="mumix-dashboard-content">
      <div class="order-admin-stats">${"<div></div>".repeat(5)}</div>
      <div class="order-owner"><div class="owner-kpis">${'<div class="owner-kpi"></div>'.repeat(5)}</div></div>
    </div></div>
  `);
  for (const path of ["src/app/admin/admin.css", "src/app/dashboard/owner.css", "src/app/dashboard.css"]) {
    await page.addStyleTag({ content: readFileSync(path, "utf8") });
  }
  for (const width of [320, 600, 704, 705]) {
    await page.setViewportSize({ width, height: 800 });
    for (const selector of [".order-admin-stats", ".owner-kpis"]) {
      const grid = page.locator(selector);
      const layout = await grid.evaluate(el => {
        const cards = [...el.children].map(card => card.getBoundingClientRect());
        return {
          columns: getComputedStyle(el).gridTemplateColumns.split(" ").length,
          lastWidth: cards.at(-1)!.width,
          gridWidth: el.getBoundingClientRect().width,
        };
      });
      if (width <= 704) {
        expect(layout.columns, `${selector} at ${width}px`).toBe(2);
        expect(Math.abs(layout.lastWidth - layout.gridWidth)).toBeLessThanOrEqual(1);
      } else {
        expect(layout.columns, `${selector} at ${width}px`).toBeGreaterThan(2);
      }
    }
  }
});

test("account popover does not move the shared dashboard header", async ({ page }) => {
  await loginAdmin(page);
  // Wait for the streamed summary to replace its skeleton before measuring the grid.
  await expect(page.locator(".order-admin-stats")).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const trigger = page.getByLabel("Buka menu akun");
  const menu = page.locator(".mumix-dashboard-account-popover");
  const geometry = () => page.locator(".mumix-dashboard-bar").evaluate(bar => {
    const elements = [bar, bar.querySelector(".mumix-dashboard-brand"), bar.querySelector(".mumix-dashboard-account>summary"), document.querySelector(".mumix-dashboard-grid")];
    return elements.flatMap(el => {
      if (!el) throw new Error("Dashboard layout element missing");
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    });
  });
  for (const size of viewports) {
    await page.setViewportSize(size);
    const stats = await page.locator(".order-admin-stats").boundingBox();
    const revenue = await page.locator(".order-admin-revenue").boundingBox();
    expect(stats).not.toBeNull();
    expect(revenue).not.toBeNull();
    if (size.width >= 1200) expect(revenue!.x).toBeGreaterThan(stats!.x);
    else expect(revenue!.y).toBeGreaterThan(stats!.y);
    await expect(trigger).toBeVisible();
    const before = await geometry();
    const shift = async () => Math.max(...(await geometry()).map((value, i) => Math.abs(value - before[i])));
    await trigger.click();
    await expect(menu.getByRole("button", { name: "Keluar" })).toBeVisible();
    await expect.poll(shift).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(menu).not.toBeVisible();
    await expect.poll(shift).toBeLessThanOrEqual(1);
    await noOverflow(page);
  }
});

test("every admin panel fills its dashboard shell on mobile and desktop", async ({ page }) => {
  test.setTimeout(90000);
  await loginAdmin(page);
  for (const panel of ["ringkasan", "pelanggan", "aktivasi", "paket", "riwayat"]) {
    await page.goto("/admin?bagian=" + panel);
    const content = page.locator(".order-admin");
    await expect(content).toBeVisible();
    for (const size of [...viewports, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(size);
      await noOverflow(page);
      await expect.poll(() => content.evaluate(el => {
        const shell = el.closest(".mumix-dashboard-content");
        if (!shell) throw new Error("Shared dashboard shell missing");
        const r = shell.getBoundingClientRect(), c = el.getBoundingClientRect(), css = getComputedStyle(shell);
        const left = r.left + parseFloat(css.borderLeftWidth) + parseFloat(css.paddingLeft);
        const right = r.right - parseFloat(css.borderRightWidth) - parseFloat(css.paddingRight);
        return Math.max(Math.abs(c.left - left), Math.abs(c.right - right));
      }), { message: panel + " / " + size.width }).toBeLessThanOrEqual(1);
    }
  }
});

test("admin dialogs remain centered, scrollable and dismissible", async ({ page }) => {
  test.setTimeout(90000);
  await loginAdmin(page);
  await page.goto("/admin?bagian=paket");
  const trigger = button(page, "+ Buat paket");
  const dialog = page.getByRole("dialog", { name: "Buat paket" });
  const close = dialog.getByRole("button", { name: "Tutup", exact: true });
  const body = dialog.locator(".order-admin-dialog-body");
  for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 667, height: 375 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    await trigger.click();
    await expect(close).toBeInViewport();
    await expect.poll(() => dialog.evaluate(el => {
      const r = el.getBoundingClientRect();
      return Math.max(0, -r.left, -r.top, r.right - innerWidth, r.bottom - innerHeight);
    })).toBeLessThanOrEqual(1);
    await expect.poll(() => dialog.evaluate(el => {
      const r = el.getBoundingClientRect();
      return Math.max(Math.abs(r.left + r.width / 2 - innerWidth / 2), Math.abs(r.top + r.height / 2 - innerHeight / 2));
    })).toBeLessThanOrEqual(2);
    if (size.width <= 704) await expect.poll(() => dialog.evaluate(el => innerWidth - el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(20);
    await expect.poll(() => body.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).overflowY)).toBe("hidden");
    await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(dialog.getByRole("button", { name: "Simpan paket", exact: true })).toBeInViewport();
    await expect(close).toBeInViewport();
    await close.click();
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
    await noOverflow(page);
  }
});
