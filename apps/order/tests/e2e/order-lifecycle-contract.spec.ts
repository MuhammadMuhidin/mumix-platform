import { expect, test, type BrowserContext, type Page, type Request } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import sharp from "sharp";
import type { OrderInput } from "../../src/modules/order/input";
import { activatePassword, button, completeEmailRecovery, createPlan, expectPasswordRejected, inspectLayout, link, login, loginAdmin, mobile, noOverflow, nonce, origin, password, provisionOwner, section, success, temporaryCredential } from "./support";

type QRPayload = { mode: "QR"; slug: string; token: string; order: OrderInput };
type EditPayload = { mode: "EDIT"; orderId: string; version: number; order: OrderInput };
const days = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

async function addTable(owner: Page, name: string) {
  await owner.goto("/dashboard/manage?bagian=meja");
  const tables = section(owner, "Meja");
  await tables.getByRole("button", { name: "+ Tambah meja", exact: true }).click();
  await tables.getByLabel("Nama meja", { exact: true }).fill(name);
  await tables.getByRole("button", { name: "Tambah meja", exact: true }).click();
  await tables.locator("article").filter({ hasText: name }).getByRole("button", { name: "Pengaturan meja" }).click();
  const dialog = owner.getByRole("dialog", { name: "Pengaturan " + name });
  const href = await dialog.getByRole("link", { name: "Buka tautan pemesanan" }).getAttribute("href");
  if (!href || !/\/t\/[a-f0-9]{64}$/.test(href)) throw new Error("Missing valid table link");
  return { href, dialog, token: href.split("/").at(-1)! };
}

async function changePrice(owner: Page, amount: number) {
  await owner.goto("/dashboard/manage?bagian=menu");
  const catalog = section(owner, "Menu");
  await catalog.locator("article").filter({ hasText: "Nasi Goreng" }).getByRole("link", { name: "Edit menu" }).click();
  const form = catalog.locator("form").filter({ has: button(owner, "Simpan menu") });
  await form.getByLabel("Harga (Rp)", { exact: true }).fill(String(amount));
  await form.getByRole("button", { name: "Simpan menu", exact: true }).click();
  await expect(catalog.getByRole("heading", { name: "Nasi Goreng · Rp" + amount.toLocaleString("id-ID") })).toBeVisible();
}

async function prepareSchedule(owner: Page) {
  await owner.goto("/dashboard/manage?bagian=jadwal");
  const schedule = section(owner, "Jadwal mingguan");
  const monday = schedule.getByRole("region", { name: "Senin", exact: true });
  const tuesday = schedule.getByRole("region", { name: "Selasa", exact: true });
  await monday.getByLabel("Status Senin").selectOption("custom");
  await monday.getByLabel("Jam buka Senin").fill("10:00");
  await monday.getByLabel("Jam tutup Senin").fill("22:00");
  await tuesday.getByLabel("Status Selasa").selectOption("full");
  await expect(monday.getByText("Tersimpan", { exact: true })).toBeVisible();
  await expect(tuesday.getByText("Tersimpan", { exact: true })).toBeVisible();
  await expect(monday.getByLabel("Jam buka Senin")).toHaveValue("10:00");
  await expect(monday.getByLabel("Jam tutup Senin")).toHaveValue("22:00");
  await owner.reload();
  await expect(monday.getByLabel("Jam buka Senin")).toHaveValue("10:00");
  await expect(monday.getByLabel("Jam tutup Senin")).toHaveValue("22:00");
  await expect(tuesday.getByLabel("Status Selasa")).toHaveValue("full");
  const stale = await owner.request.patch("/api/operating-hours", { headers: { origin },
    data: { weekday: 1, expected: { mode: "closed", open: 540, close: 1260 }, value: { mode: "custom", open: 480, close: 1080 } } });
  expect(stale.status()).toBe(409);
  expect((await stale.json()).value).toEqual({ mode: "custom", open: 600, close: 1320 });
  for (const day of days) {
    const region = schedule.getByRole("region", { name: day, exact: true });
    await region.getByLabel("Status " + day).selectOption("full");
    await expect(region.getByText("Tersimpan", { exact: true })).toBeVisible();
  }
  await owner.reload();
  for (const day of days) await expect(schedule.getByLabel("Status " + day)).toHaveValue("full");
}

async function assertPublicPlan(page: Page, name: string) {
  await page.goto("/");
  const card = page.locator(".mumix-subscription-card").filter({ has: page.getByRole("heading", { name, exact: true }) });
  await expect(card.locator("del")).toHaveText("Rp60.000");
  await expect(card.getByText("Rp50.000", { exact: true })).toBeVisible();
  await expect(card.getByText("Hemat 16,7%")).toBeVisible();
  await expect(card.getByText("Paket unggulan")).toBeVisible();
  await page.setViewportSize(mobile);
  expect(await page.locator(".mumix-subscription-grid").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(1);
  const details = card.getByRole("button", { name: "Lihat detail yang didapat" });
  const dialog = page.getByRole("dialog", { name: "Detail yang didapat" });
  for (const close of ["button", "escape"]) {
    await details.click();
    await expect(dialog.getByRole("heading", { name: "Fitur Mumix Resto" })).toBeVisible();
    await expect(dialog.getByRole("button")).toHaveCount(1);
    if (close === "button") await dialog.getByRole("button", { name: "Tutup", exact: true }).click();
    else await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(details).toBeFocused();
  }
  await expect(card.locator(".mumix-subscription-cta").first()).toHaveCSS("border-radius", "8px");
  const choose = card.getByRole("link", { name: "Pilih paket" });
  if (await choose.count()) {
    const href = await choose.getAttribute("href");
    const url = new URL(href!);
    expect(url.hostname).toBe("wa.me");
    const message = url.searchParams.get("text");
    for (const value of ["Mumix Resto", "Paket: ", "Harga: Rp50.000", "Harga normal: Rp60.000", "Hemat: 16,7%"]) expect(message).toContain(value);
    expect(message).toMatch(/Durasi: \d+ hari/);
  } else {
    await expect(card.getByRole("button", { name: "Pilih paket" })).toBeDisabled();
    await expect(card).toContainText("Pemesanan WhatsApp belum tersedia.");
  }
}

async function assertPasswordGuard(owner: Page) {
  await owner.getByLabel("Buka menu akun").click();
  await link(owner, "Ganti kata sandi").click();
  await expect(owner).toHaveURL(/\/change-password$/);
  const card = owner.locator(".mumix-auth-card");
  await expect(card.getByRole("button", { name: "Simpan kata sandi", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Keluar", exact: true })).toHaveCount(0);
  await card.getByRole("link", { name: "Batal", exact: true }).click();
  await expect(owner).toHaveURL(/\/dashboard$/);
  await owner.goto("/change-password");
  const current = owner.getByLabel("Kata sandi saat ini", { exact: true });
  await expect(current).toBeVisible();
  await current.evaluate(input => { (input as HTMLInputElement).disabled = true; });
  const secret = password();
  await owner.getByLabel("Kata sandi baru", { exact: true }).fill(secret);
  await owner.getByLabel("Ulangi kata sandi", { exact: true }).fill(secret);
  await button(owner, "Simpan kata sandi").click();
  await expectPasswordRejected(owner);
  await owner.goto("/dashboard");
}

async function assertReports(owner: Page) {
  await owner.goto("/dashboard/orders");
  await link(owner, "Riwayat transaksi").click();
  await expect(owner.getByRole("heading", { name: "Riwayat transaksi" })).toBeVisible();
  await expect(owner.getByRole("heading", { name: "Menunggu pembayaran" })).toHaveCount(0);
  await owner.goto("/dashboard/reports");
  await inspectLayout(owner, "reports");
  const presets = owner.getByRole("navigation", { name: "Periode cepat" });
  await expect(presets.getByRole("link")).toHaveCount(4);
  for (const label of ["Hari ini", "Kemarin", "7 hari terakhir", "Bulan ini"]) {
    const choice = presets.getByRole("link", { name: label, exact: true });
    await choice.click();
    for (const reload of [false, true]) {
      if (reload) await owner.reload();
      await expect(choice).toHaveAttribute("aria-current", "page");
      await expect(presets.locator('[aria-current="page"]')).toHaveCount(1);
    }
  }
  const todayHref = await presets.getByRole("link", { name: "Hari ini", exact: true }).getAttribute("href");
  const today = new URL(todayHref!, origin).searchParams.get("to")!;
  const endOfMonth = new Date(today + "T00:00:00Z");
  endOfMonth.setUTCMonth(endOfMonth.getUTCMonth() + 1, 0);
  const end = endOfMonth.toISOString().slice(0, 10);
  await expect(owner.getByLabel("Dari", { exact: true })).toHaveValue(today.slice(0, 8) + "01");
  await expect(owner.getByLabel("Sampai", { exact: true })).toHaveValue(end);
  const exportHref = await link(owner, "Ekspor Excel").getAttribute("href");
  expect(new URL(exportHref!, origin).searchParams.get("to")).toBe(end);
  await owner.setViewportSize(mobile);
  await expect(presets).toHaveCSS("display", "grid");
  expect(await presets.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(2);
  await button(owner, "Terapkan filter").click();
  await expect(owner).toHaveURL(/period=custom/);
  await expect(presets.locator('[aria-current="page"]')).toHaveCount(0);
  await noOverflow(owner);
  await owner.setViewportSize({ width: 1440, height: 900 });
  await noOverflow(owner);
  await expect(owner.locator(".dashboard-hero .owner-hero-value")).toHaveText("Rp20.000");
  const file = await owner.request.get((await link(owner, "Ekspor Excel").getAttribute("href"))!);
  expect(file.ok()).toBe(true);
  expect((await file.body()).subarray(0, 2).toString()).toBe("PK");
  await owner.goto("/dashboard");
  await expect(owner.locator(".owner-kpi").filter({hasText:"Total pembayaran hari ini"}).locator("strong")).toHaveText("Rp20.000");
}

async function saveSettings(owner: Page) {
  const before = owner.url();
  await button(owner, "Simpan pengaturan").click();
  await expect.poll(() => owner.url()).not.toBe(before);
  await expect(owner).toHaveURL(/success=1/);
}

async function assertThermal(owner: Page, cashier: Page, detail: string) {
  await owner.goto("/dashboard/manage?bagian=identitas");
  const fee = owner.getByLabel("Biaya layanan (%)", { exact: true });
  const tax = owner.getByLabel("Pajak (%)", { exact: true });
  await expect(fee).toHaveValue("0");
  await expect(tax).toHaveValue("0");
  await fee.fill("2,55");
  await tax.fill("10");
  await saveSettings(owner);
  await owner.reload();
  await expect(fee).toHaveValue("2.55");
  await expect(tax).toHaveValue("10");
  await fee.fill("0");
  await tax.fill("0");
  await saveSettings(owner);
  await expect(fee).toHaveValue("0");
  await expect(tax).toHaveValue("0");
  for (const width of [58, 80]) {
    await owner.goto("/dashboard/manage?bagian=identitas");
    const paper = owner.locator('select[name="paperWidth"]');
    await expect(paper).toBeVisible();
    await paper.selectOption(String(width));
    await expect(paper).toHaveValue(String(width));
    await saveSettings(owner);
    await cashier.goto(detail + "/print?kind=receipt");
    await cashier.emulateMedia({ media: "print" });
    const receipt = cashier.locator(".receipt");
    await expect(receipt).toBeVisible();
    expect((await receipt.boundingBox())!.width).toBeCloseTo((width - 4) * 96 / 25.4, 0);
    await receipt.locator(".order-receipt-item").first().evaluate(el => { el.textContent = "Menu".repeat(80); });
    await receipt.locator(".order-receipt-amount").first().evaluate(el => { el.textContent = "Rp9.223.372.036.854.775.807"; });
    await expect.poll(() => receipt.evaluate(el => Math.max(0, ...[el, ...el.querySelectorAll<HTMLElement>(".order-receipt-item,.order-receipt-amount,dd")].map(node => node.scrollWidth - node.clientWidth)))).toBeLessThanOrEqual(1);
    await receipt.screenshot({ path: test.info().outputPath("thermal-" + width + ".png") });
  }
  await cashier.emulateMedia({ media: "screen" });
}


type Scenario = "provisioning" | "qr" | "cashier" | "reports" | "isolation" | "rate";
async function basicSetup(admin: Page, browser: import("@playwright/test").Browser, contexts: BrowserContext[], suffix: string, watch: (page: Page) => void, needsCashier: boolean) {
  await loginAdmin(admin, "lifecycle");
  const plan = await createPlan(admin, "Paket E2E " + suffix, 30, 50000);
  const fixture = await provisionOwner(admin, browser, plan, "Outlet E2E " + suffix, "e2e-" + suffix, "owner+" + suffix + "@example.test", watch, false);
  contexts.push(fixture.context);
  const owner = fixture.page;
  await owner.goto("/dashboard/manage?bagian=kategori");
  const category = section(owner, "Kategori");
  await category.getByRole("button", { name: "+ Tambah kategori", exact: true }).click();
  await category.getByLabel("Nama kategori").fill("Makanan");
  await category.getByRole("button", { name: "Tambah kategori", exact: true }).click();
  await expect(category.getByText("Makanan", { exact: true })).toBeVisible();
  await owner.goto("/dashboard/manage?bagian=menu");
  const menu = section(owner, "Menu");
  await menu.getByRole("button", { name: "+ Tambah menu", exact: true }).click();
  const dialog = owner.getByRole("dialog", { name: "Tambah menu", exact: true });
  await dialog.getByLabel("Nama menu").fill("Nasi Goreng");
  await dialog.getByLabel("Harga (Rp)", { exact: true }).fill("20000");
  await dialog.getByRole("button", { name: "Tambah menu", exact: true }).click();
  await expect(menu.getByText("Nasi Goreng · Rp20.000", { exact: true })).toBeVisible();
  const table = await addTable(owner, "Meja 01");
  const secondTable = await addTable(owner, "Meja 02");
  await owner.goto("/dashboard/manage?bagian=jadwal");
  const schedule = section(owner, "Jadwal mingguan");
  for (const day of days) {
    const row = schedule.getByRole("region", { name: day, exact: true });
    await row.getByLabel("Status " + day).selectOption("full");
    await expect(row.getByText("Tersimpan", { exact: true })).toBeVisible();
  }
  await owner.reload();
  for (const day of days) await expect(schedule.getByLabel("Status " + day)).toHaveValue("full");
  let cashierTemporary = "";
  if (needsCashier) {
    await owner.goto("/dashboard/manage?bagian=kasir");
    const staff = section(owner, "Akun kasir");
    await staff.getByRole("button", { name: "+ Buat kasir", exact: true }).click();
    await staff.getByLabel("Username", { exact: true }).fill("cashier-" + suffix);
    await staff.getByRole("button", { name: "Buat kasir", exact: true }).click();
    cashierTemporary = await temporaryCredential(owner);
    await owner.reload();
    await expect(staff.getByText("cashier-" + suffix, { exact: true })).toBeVisible();
  }
  return { plan, owner, table, secondTable, cashierTemporary };
}

async function seedOrder(guest: Page, href: string) {
  await guest.goto(href);
  await expect(guest.getByRole("heading", { name: "Nasi Goreng", exact: true })).toBeVisible();
  await button(guest, "Tambah").click();
  await expect(guest.getByRole("heading", { name: "Total Rp20.000", exact: true })).toBeVisible();
  await guest.getByLabel("Nama panggilan (opsional)").fill("Tamu E2E");
  const pending = guest.waitForResponse(r => r.url().endsWith("/api/orders") && r.request().method() === "POST");
  await button(guest, "Buat pesanan").click();
  const response = await pending;
  expect(response.ok()).toBe(true);
  const payload = response.request().postDataJSON() as QRPayload;
  const { id } = await response.json() as { id: string };
  expect(id).toMatch(/^[a-f0-9-]{36}$/);
  await expect(guest).toHaveURL(/\/receipt\/[a-f0-9]{64}$/);
  return { id, payload };
}

async function seedPaidOrder(cashier: Page, guest: Page, id: string) {
  const detail = "/dashboard/orders/" + id;
  await cashier.goto(detail);
  await link(cashier, "Ubah pesanan").click();
  await cashier.getByLabel("Nama panggilan (opsional)").fill("Tamu E2E diperbarui");
  const pending = cashier.waitForResponse(r => r.url().endsWith("/api/orders") && r.request().method() === "POST");
  await button(cashier, "Simpan perubahan").click();
  const response = await pending;
  expect(response.ok()).toBe(true);
  const edit = response.request().postDataJSON() as EditPayload;
  await expect(cashier).toHaveURL(new RegExp("/dashboard/orders/" + id + "$"));
  await button(cashier, "Proses pembayaran").click();
  await expect(button(cashier, "Mulai penerimaan uang")).toBeVisible();
  await cashier.getByLabel("Rincian telah disetujui pengunjung dan seluruh menu tersedia.").check();
  await button(cashier, "Mulai penerimaan uang").click();
  await cashier.getByLabel("Uang diterima (Rp)").fill("50000");
  await cashier.getByLabel("Dana telah diterima dan transaksi tidak dapat dibatalkan.").check();
  await button(cashier, "Konfirmasi lunas").click();
  await expect(cashier.getByRole("heading", { name: "Lunas", exact: true })).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "Lunas", exact: true })).toBeVisible();
  return { detail, edit };
}

const scenarios: { phase: Scenario; title: string }[] = [
  { phase: "provisioning", title: "Order lifecycle: admin provisioning, account security and owner onboarding" },
  { phase: "qr", title: "Order lifecycle: QR cart, cross-tab sync, receipt and idempotent creation" },
  { phase: "cashier", title: "Order lifecycle: cashier queue, edit, payment lock and confirmation replay" },
  { phase: "reports", title: "Order lifecycle: paid transaction reports and thermal printing" },
  { phase: "isolation", title: "Order lifecycle: photo and tenant isolation, renewal and account reset" },
  { phase: "rate", title: "Order lifecycle: per-table rate limit and QR rotation" },
];
for (const { phase, title } of scenarios) {
test(title, async ({ browser, page: admin }) => {
  // Every scenario provisions its own outlet; failure in one never skips the others.
  test.setTimeout(420000);
  const contexts: BrowserContext[] = [];
  const errors: string[] = [];
  const watch = (page: Page) => {
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource:")) errors.push(message.text());
    });
  };
  watch(admin);
  const suffix = nonce(), outletName = "Outlet E2E " + suffix, slug = "e2e-" + suffix;
  const username = "owner+" + suffix + "@example.test", cashierName = "cashier-" + suffix;
  const finish = () => expect(errors).toEqual([]);
  try {
    if (phase === "provisioning") {
      const plan = await test.step("admin plan and public subscription presentation", async () => {
        await loginAdmin(admin, "lifecycle");
        await admin.setViewportSize(mobile);
        await noOverflow(admin);
        await admin.getByLabel("Buka menu akun").click();
        await expect(button(admin, "Keluar")).toBeVisible();
        await admin.keyboard.press("Escape");
        await button(admin, "Buka menu").click();
        const nav = admin.getByRole("dialog", { name: "Menu utama" });
        await expect(nav.getByRole("link")).toHaveText([
          "Ringkasan",
          "Pelanggan",
          "Buat akun pelanggan",
          "Paket langganan",
          "Riwayat langganan",
          "Monitoring Aktivitas",
        ]);
        await expect(nav.getByRole("link", { name: "Monitoring Aktivitas", exact: true })).toHaveAttribute("href", "/admin?bagian=monitoring");
        await nav.getByRole("link", { name: "Paket langganan", exact: true }).click();
        await expect(admin).toHaveURL(/bagian=paket/);
        await expect(admin.getByRole("heading", { name: "Aktifkan outlet" })).toHaveCount(0);
        await inspectLayout(admin, "admin");
        const result = await createPlan(admin, "Paket E2E " + suffix, 30, 50000, 60000);
        await assertPublicPlan(admin, result.name);
        return result;
      });

      const ownerFixture = await provisionOwner(admin, browser, plan, outletName, slug, username, watch);
      contexts.push(ownerFixture.context);
      const owner = ownerFixture.page;
      await test.step("owner password, onboarding, catalog, operating schedule and staff", async () => {
        await assertPasswordGuard(owner);
        await expect(owner.getByRole("heading", { name: outletName, exact: true })).toBeVisible();
        await inspectLayout(owner, "dashboard");
        const contrast = await owner.locator(".order-owner .dashboard-hero :is(.badge, .cta)").evaluateAll(elements => elements.map(element => {
          const css = getComputedStyle(element);
          const luminance = (color: string) => {
            const channels = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
            if (!channels || channels.length !== 3) throw new Error("Expected an RGB color");
            const linear = channels.map(value => {
              const s = value / 255;
              return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
            });
            return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
          };
          const text = luminance(css.color), background = luminance(css.backgroundColor);
          return (Math.max(text, background) + .05) / (Math.min(text, background) + .05);
        }));
        expect(contrast.length).toBeGreaterThanOrEqual(4);
        expect(Math.min(...contrast)).toBeGreaterThanOrEqual(4.5);
        const originalViewport = owner.viewportSize();
        for (const width of [390, 1440]) {
          await owner.setViewportSize({ width, height: 900 });
          const sales = owner.locator(".owner-overview-sales");
          const subscription = owner.locator(".owner-overview-subscription");
          await expect(sales).toBeVisible();
          await expect(subscription.getByRole("link", { name: "Lihat detail langganan" })).toBeVisible();
          const salesBounds = await sales.boundingBox();
          const subscriptionBounds = await subscription.boundingBox();
          expect(salesBounds).not.toBeNull();
          expect(subscriptionBounds).not.toBeNull();
          if (width === 1440) expect(subscriptionBounds!.x).toBeGreaterThan(salesBounds!.x);
          else expect(subscriptionBounds!.y).toBeGreaterThan(salesBounds!.y);
          await noOverflow(owner);
        }
        if (originalViewport) await owner.setViewportSize(originalViewport);
        const onboarding = owner.getByRole("region", { name: "Siapkan outlet Anda" });
        await expect(onboarding).toBeVisible();
        await expect(onboarding.getByText("Buat kategori menu")).toBeVisible();
        await expect(onboarding.getByRole("progressbar")).toHaveAttribute("max", "6");
        await expect(owner.getByText("Total pembayaran hari ini")).toBeVisible();
        await owner.goto("/dashboard/manage");
        await expect(owner.locator(".owner-operational-grid a")).toHaveCount(8);
        await owner.goto("/dashboard/manage?bagian=kategori");
        await noOverflow(owner);
        await button(owner, "Buka menu").click();
        await expect(owner.getByRole("dialog").getByRole("link", { name: "Laporan" })).toBeVisible();
        await owner.keyboard.press("Escape");
        const category = section(owner, "Kategori");
        await category.getByRole("button", { name: "+ Tambah kategori", exact: true }).click();
        await category.getByLabel("Nama kategori").fill("Makanan");
        await category.getByRole("button", { name: "Tambah kategori", exact: true }).click();
        await expect(category.getByText("Makanan", { exact: true })).toBeVisible();
        await owner.goto("/dashboard");
        await expect(onboarding.locator("li").filter({ hasText: "Buat kategori menu" })).toContainText("Selesai");
        await owner.goto("/dashboard/manage?bagian=menu");
        const menu = section(owner, "Menu");
        await menu.getByRole("button", { name: "+ Tambah menu", exact: true }).click();
        await menu.getByLabel("Nama menu").fill("Nasi Goreng");
        await menu.getByLabel("Harga (Rp)", { exact: true }).first().fill("20000");
        await menu.getByRole("button", { name: "Tambah menu", exact: true }).click();
        await expect(menu.getByText(/Nasi Goreng · Rp20.000/)).toBeVisible();
        const available = menu.getByRole("switch", { name: "Tersedia", exact: true });
        await expect(available).toHaveAttribute("aria-checked", "true");
        for (const value of [false, true]) {
          await available.click();
          await expect(available).toHaveAttribute("aria-checked", String(value));
        }
        const table = await addTable(owner, "Meja 01");
        await table.dialog.getByRole("link", { name: "Cetak QR" }).click();
        await expect(owner.getByRole("img", { name: "QR pemesanan meja" })).toBeVisible();
        await inspectLayout(owner, "table-qr");
        const secondTable = await addTable(owner, "Meja 02");
        await inspectLayout(owner, "manage");
        await prepareSchedule(owner);
        await owner.goto("/dashboard/manage?bagian=kasir");
        const staff = section(owner, "Akun kasir");
        await staff.getByRole("button", { name: "+ Buat kasir", exact: true }).click();
        await staff.getByLabel("Username", { exact: true }).fill(cashierName);
        await staff.getByRole("button", { name: "Buat kasir", exact: true }).click();
        const cashierTemporary = await temporaryCredential(owner);
        await owner.goto("/dashboard/manage?bagian=kasir");
        await expect(staff.getByText(cashierName, { exact: true })).toBeVisible();
        return { table, secondTable, cashierTemporary };
      });

      finish();
      return;
    }
    const { plan, owner, table, secondTable, cashierTemporary } = await test.step("independent outlet fixture", () =>
      basicSetup(admin, browser, contexts, suffix, watch, phase !== "qr" && phase !== "rate"));
    const guestContext = await browser.newContext({ baseURL: origin, viewport: mobile });
    contexts.push(guestContext);
    const guest = await guestContext.newPage();
    watch(guest);
    if (phase === "qr") {
      const secondTab = await guestContext.newPage();
      watch(secondTab);
      const original = await test.step("guest QR-only cart, cross-tab sync, and submitted receipt", async () => {
        expect((await guest.goto("/" + slug))?.status()).toBe(404);
        await guest.goto(table.href);
        await expect(guest.getByRole("heading", { name: outletName })).toBeVisible();
        await guest.getByRole("group", { name: "Kategori menu" }).getByRole("button", { name: "Makanan" }).click();
        await expect(guest.getByRole("heading", { name: "Nasi Goreng" })).toBeVisible();
        await button(guest, "Tambah").click();
        await expect(guest.getByRole("heading", { name: "Total Rp20.000" })).toBeVisible();
        await expect(guest.getByRole("link", { name: /Lihat keranjang/ })).toBeVisible();
        for (const width of [320, 390, 600]) {
          await guest.setViewportSize({ width, height: 650 });
          await noOverflow(guest);
          await guest.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
          const gap = () => guest.evaluate(() => document.querySelector(".cart-jump")!.getBoundingClientRect().top - document.querySelector(".cart-summary")!.getBoundingClientRect().bottom);
          await expect.poll(gap).toBeGreaterThanOrEqual(4);
          await expect.poll(gap).toBeLessThanOrEqual(24);
          await expect(button(guest, "Buat pesanan")).toBeInViewport({ ratio: 1 });
          const clear = () => guest.evaluate(() => {
            const submit = document.querySelector(".cart-summary > button")!.getBoundingClientRect();
            const dock = document.querySelector(".cart-jump")!.getBoundingClientRect();
            return submit.bottom <= dock.top && dock.bottom <= innerHeight;
          });
          await expect.poll(clear).toBe(true);
        }
        await guest.setViewportSize(mobile);
        await secondTab.goto(table.href);
        await button(secondTab, "Tambah jumlah Nasi Goreng").click();
        await expect(guest.getByRole("heading", { name: "Total Rp40.000" })).toBeVisible();
        await button(guest, "Kurangi Nasi Goreng").click();
        for (const tab of [guest, secondTab]) await expect(tab.getByRole("heading", { name: "Total Rp20.000" })).toBeVisible();
        await inspectLayout(guest, "table-cart");
        await guest.evaluate(() => {
          const draft = Object.keys(localStorage).find(key => key.startsWith("mumix-order:cart:") && !key.endsWith(":last"));
          if (!draft) throw new Error("Cart draft missing");
          localStorage.setItem(draft + ":last", "a".repeat(64));
          localStorage.setItem("mumix-order:cart:legacy:other-table:last", "b".repeat(64));
        });
        await guest.reload();
        await expect(guest.getByRole("heading", { name: "Keranjang (1)" })).toBeVisible();
        await expect(button(guest, "Lihat pesanan terakhir")).toHaveCount(0);
        await expect.poll(() => guest.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("mumix-order:cart:") && key.endsWith(":last")))).toEqual([]);
        await guest.getByLabel("Nama panggilan (opsional)").fill("Tamu E2E");
        const request = guest.waitForRequest(r => r.url().endsWith("/api/orders") && r.method() === "POST");
        await button(guest, "Buat pesanan").click();
        await expect(guest).toHaveURL(/\/receipt\/[a-f0-9]{64}$/);
        await expect(guest.getByRole("heading", { name: "Menunggu pembayaran" })).toBeVisible();
        // ReceiptPair renders the total as a definition-list value, not a heading.
        await expect(guest.locator(".order-receipt-total dd")).toHaveText("Rp20.000");
        await expect(secondTab.getByRole("heading", { name: "Keranjang (0)" })).toBeVisible();
        await secondTab.reload();
        await expect(secondTab.getByRole("heading", { name: "Keranjang (0)" })).toBeVisible();
        await expect(secondTab.getByLabel("Nama panggilan (opsional)")).toHaveValue("");
        await expect(button(secondTab, "Lihat pesanan terakhir")).toHaveCount(0);
        expect(await secondTab.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("mumix-order:cart:") && key.endsWith(":last")))).toEqual([]);
        return (await request).postDataJSON() as QRPayload;
      });

      const post = (data: QRPayload) => guest.request.post("/api/orders", { headers: { origin }, data });
      const newOrder = (name: string, token = original.token) => post({ ...original, token, order: {
        ...original.order, guestName: name, requestKey: randomUUID(), receiptToken: randomBytes(32).toString("hex"),
      } });
      await test.step("stale prices rejected and committed request retries are idempotent", async () => {
        await changePrice(owner, 25000);
        expect((await newOrder("Harga lama")).status()).toBe(409);
        const retries = await Promise.all([post(original), post(original)]);
        for (const result of retries) expect(result.ok()).toBe(true);
        expect(await retries[0].json()).toEqual(await retries[1].json());
        await expect(guest.locator(".order-receipt-total dd")).toHaveText("Rp20.000");
        await changePrice(owner, 20000);
        const results = await Promise.all(Array.from({ length: 4 }, (_, i) => newOrder("Meja bersama " + i)));
        for (const result of results) expect(result.ok()).toBe(true);
        const ids = await Promise.all(results.map(async result => (await result.json()).id as string));
        expect(new Set(ids).size).toBe(4);
        await inspectLayout(guest, "receipt-pending");
        return ids;
      });

      finish();
      return;
    }
    const { id, payload: original } = await test.step("create QR order fixture", () => seedOrder(guest, table.href));
    const post = (data: QRPayload) => guest.request.post("/api/orders", { headers: { origin }, data });
    const newOrder = (name: string, token = original.token) => post({ ...original, token, order: {
      ...original.order, guestName: name, requestKey: randomUUID(), receiptToken: randomBytes(32).toString("hex"),
    } });
    if (phase === "rate") {
      await test.step("per-table rate limit survives token rotation", async () => {
        let limited = false;
        for (let i = 0; i < 21; i++) {
          const response = await newOrder("Batas pesanan " + i);
          if (response.status() === 429) {
            expect(Number(response.headers()["retry-after"])).toBeGreaterThan(0);
            limited = true;
            break;
          }
          expect(response.status()).toBe(200);
        }
        expect(limited).toBe(true);
        expect((await newOrder("Meja kedua", secondTable.token)).status()).toBe(200);
        await owner.goto("/dashboard/manage?bagian=meja");
        const card = section(owner, "Meja").locator("article").filter({ hasText: "Meja 01" });
        const trigger = card.getByRole("button", { name: "Pengaturan meja" });
        const dialog = owner.getByRole("dialog", { name: "Pengaturan Meja 01" });
        await trigger.click();
        await dialog.getByLabel("Ganti tautan (tautan lama tidak berlaku)").check();
        owner.once("dialog", native => native.accept());
        await dialog.getByRole("button", { name: "Simpan meja" }).click();
        await expect.poll(async () => (await guest.request.get(table.href)).status()).toBe(404);
        expect((await post(original)).ok()).toBe(false);
        await owner.reload();
        await trigger.click();
        const rotated = (await dialog.getByLabel("Tautan meja").inputValue()).split("/").at(-1);
        expect(rotated).toMatch(/^[a-f0-9]{64}$/);
        expect((await newOrder("Setelah rotasi", rotated!)).status()).toBe(429);
      });
      finish();
      return;
    }
    const cashierContext = await browser.newContext({ baseURL: origin, viewport: mobile });
    contexts.push(cashierContext);
    const cashier = await cashierContext.newPage();
    watch(cashier);
    if (phase === "cashier") {
      const responses = await Promise.all(Array.from({ length: 4 }, (_, i) => newOrder("Meja bersama " + i)));
      for (const response of responses) expect(response.ok()).toBe(true);
      const independent = await Promise.all(responses.map(async response => (await response.json()).id as string));
      expect(new Set(independent).size).toBe(4);
      await test.step("cashier first login, queue filters, sound, cancellation and edit idempotency", async () => {
        await activatePassword(cashier, cashierName, cashierTemporary, true);
        await cashier.goto("/dashboard/orders/new");
        await inspectLayout(cashier, "cashier-cart");
        await cashier.goto("/dashboard/orders");
        await inspectLayout(cashier, "queue");
        await expect(link(cashier, "Hari ini")).toHaveAttribute("aria-current", "page");
        await link(cashier, "Kemarin").click();
        await expect(link(cashier, "Kemarin")).toHaveAttribute("aria-current", "page");
        await expect(cashier.getByRole("heading", { name: "Menunggu pembayaran" })).toBeVisible();
        await link(cashier, "Hari ini").click();
        const on = button(cashier, "Aktifkan suara"), off = button(cashier, "Matikan suara");
        const dimensions = async () => {
          const box = await cashier.locator(".order-sound-toggle").boundingBox();
          if (!box) throw new Error("Sound toggle missing");
          return [box.width, box.height];
        };
        await expect(on).toHaveAttribute("aria-pressed", "false");
        const before = await dimensions();
        await on.click();
        await expect(off).toHaveAttribute("aria-pressed", "true");
        expect(await dimensions()).toEqual(before);
        await cashier.reload();
        await expect(off).toHaveAttribute("aria-pressed", "true");
        expect(await dimensions()).toEqual(before);
        await link(cashier, "← Dashboard").click();
        await cashier.getByRole("link", { name: /Buka antrean pesanan/ }).click();
        await expect(off).toHaveAttribute("aria-pressed", "true");
        await off.click();
        await cashier.reload();
        await expect(on).toHaveAttribute("aria-pressed", "false");
        expect(await dimensions()).toEqual(before);
        // Open the mobile drawer so the permission assertion cannot pass on hidden navigation.
        await button(cashier, "Buka menu").click();
        const cashierNav = cashier.getByRole("dialog", { name: "Menu utama" }).getByRole("navigation", { name: "Menu utama" });
        await expect(cashierNav).toBeVisible();
        await expect(cashierNav.getByRole("link", { name: "Pesanan", exact: true })).toBeVisible();
        await expect(cashierNav.getByRole("link", { name: "Laporan", exact: true })).toHaveCount(0);
        await cashier.keyboard.press("Escape");
        await expect(cashier.getByRole("dialog", { name: "Menu utama" })).not.toBeVisible();
        await cashier.getByRole("link").filter({ hasText: "Meja bersama 0" }).click();
        await cashier.getByLabel("Alasan pembatalan").fill("Pengunjung membatalkan pesanan");
        await button(cashier, "Batalkan pesanan").click();
        await expect(cashier).toHaveURL(/\/dashboard\/orders\?cancel=success$/);
        await expect(cashier.getByRole("status").filter({ hasText: "Pesanan berhasil dibatalkan." })).toBeVisible();
        await expect(cashier.getByRole("link").filter({ hasText: "Meja bersama 0" })).toHaveCount(0);
        await owner.goto("/dashboard/orders/" + independent[0]);
        await expect(owner.getByRole("heading", { name: "Dibatalkan", exact: true })).toBeVisible();
        await cashier.getByRole("link").filter({ hasText: "Tamu E2E" }).click();
        await link(cashier, "Ubah pesanan").click();
        await inspectLayout(cashier, "edit");
        const request = cashier.waitForRequest(r => r.url().endsWith("/api/orders") && r.method() === "POST");
        await cashier.getByLabel("Nama panggilan (opsional)").fill("Tamu E2E diperbarui");
        await button(cashier, "Simpan perubahan").click();
        await expect(cashier).toHaveURL(/\/dashboard\/orders\/[a-f0-9-]{36}$/);
        const payload = (await request).postDataJSON() as EditPayload;
        const submit = (data: EditPayload) => cashier.request.post("/api/orders", { headers: { origin }, data });
        const retries = await Promise.all([submit(payload), submit(payload)]);
        for (const result of retries) expect(result.ok()).toBe(true);
        expect((await submit({ ...payload, order: { ...payload.order, guestName: "Data berbeda" } })).status()).toBe(409);
        return payload;
      });

      await test.step("checkout lock, payment response replay, immutable paid receipt", async () => {
        await button(cashier, "Proses pembayaran").click();
        await expect(button(cashier, "Mulai penerimaan uang")).toBeVisible();
        const path = new URL(cashier.url()).pathname;
        await owner.goto(path);
        await expect(owner.getByText("Pesanan sedang diproses kasir lain.")).toBeVisible();
        await cashier.getByLabel("Rincian telah disetujui pengunjung dan seluruh menu tersedia.").check();
        await button(cashier, "Mulai penerimaan uang").click();
        await inspectLayout(cashier, "collection");
        await cashier.getByLabel("Uang diterima (Rp)").fill("50000");
        await expect(cashier.getByText("Kembalian Rp30.000")).toBeVisible();
        await cashier.getByLabel("Dana telah diterima dan transaksi tidak dapat dibatalkan.").check();
        const checkoutRoute = (url: URL) => url.pathname === path;
        let committed = false;
        await cashier.route(checkoutRoute, async route => {
          if (route.request().method() !== "POST") return route.continue();
          const first = await route.fetch({ maxRedirects: 0 });
          expect(success(first)).toBe(true);
          const receipt = await guest.request.get(guest.url());
          committed = receipt.ok() && (await receipt.text()).includes(">Lunas<");
          const replay = await route.fetch({ maxRedirects: 0 });
          expect(success(replay)).toBe(true);
          await route.fulfill({ response: replay });
        });
        try {
          await button(cashier, "Konfirmasi lunas").click();
          await expect(cashier.getByRole("heading", { name: "Lunas", exact: true })).toBeVisible();
          expect(committed).toBe(true);
        } finally { await cashier.unroute(checkoutRoute); }
        await expect(button(cashier, "Batalkan pesanan")).toHaveCount(0);
        await expect(link(cashier, "Ubah pesanan")).toHaveCount(0);
        await guest.reload();
        await expect(guest.getByRole("heading", { name: "Lunas", exact: true })).toBeVisible();
        await expect(guest.locator(".order-receipt-total dd")).toHaveText("Rp20.000");
        await inspectLayout(guest, "receipt-paid");
        await link(cashier, "Tiket dapur").click();
        await expect(cashier.getByRole("heading", { name: "TIKET DAPUR" })).toBeVisible();
        await expect(cashier.getByText("Rp20.000", { exact: false })).toHaveCount(0);
        await inspectLayout(cashier, "kitchen");
        return path;
      });

      finish();
      return;
    }
    await activatePassword(cashier, cashierName, cashierTemporary);
    const { detail, edit } = await test.step("independent paid order fixture", () => seedPaidOrder(cashier, guest, id));
    if (phase === "reports") {
      await test.step("thermal layouts, fee precision and report filters", async () => {
        await assertThermal(owner, cashier, detail);
        await assertReports(owner);
      });

      finish();
      return;
    }
    await test.step("concurrent photo uploads and cross-tenant access denial", async () => {
      const photoPath = "/api/menu-photo/" + original.order.lines[0].menuId;
      const photo = await sharp({ create: { width: 32, height: 24, channels: 3, background: "#94693f" } }).png().toBuffer();
      const options = { headers: { origin, "content-type": "image/png" }, data: photo };
      const uploads = await Promise.all([owner.request.put(photoPath, options), owner.request.put(photoPath, options)]);
      for (const upload of uploads) expect(upload.status()).toBe(200);
      const image = await owner.request.get(photoPath);
      expect(image.headers()["cache-control"]).toContain("no-store");
      expect((await sharp(await image.body()).metadata()).format).toBe("jpeg");
      const timings: Record<string, number[]> = {};
      for (const [label, request, url] of [["queue", cashier.request, "/dashboard/orders"], ["report", owner.request, "/dashboard/reports"], ["photo", owner.request, photoPath]] as const) {
        timings[label] = [];
        for (let batch = 0; batch < 3; batch++) {
          await Promise.all(Array.from({ length: 4 }, async () => {
            const start = performance.now();
            const response = await request.get(url);
            expect(response.status()).toBe(200);
            await response.body();
            timings[label].push(Math.round(performance.now() - start));
          }));
        }
      }
      await test.info().attach("parallel-http-ms", { body: JSON.stringify(timings), contentType: "application/json" });
      const short = await createPlan(admin, "Paket Tujuh Hari " + suffix, 7, 15000);
      const other = await provisionOwner(admin, browser, short, "Kedai Pesisir " + suffix, "pesisir-" + suffix, "other+" + suffix + "@example.test", watch);
      contexts.push(other.context);
      const outsider = other.page;
      await expect(outsider.getByText(/Langganan berakhir dalam 7 hari/)).toBeVisible();
      await outsider.goto("/dashboard/orders");
      await expect(outsider.getByText("Belum ada pesanan menunggu pembayaran.")).toBeVisible();
      for (const path of [detail, detail + "/edit", detail + "/print"]) {
        expect((await outsider.request.get(path)).status(), path).toBe(404);
      }
      expect((await guest.request.get("/receipt/" + randomBytes(32).toString("hex"))).status()).toBe(404);
      expect((await outsider.request.post("/api/orders", { headers: { origin }, data: edit })).status()).toBe(409);
      expect((await outsider.request.get(photoPath)).status()).toBe(404);
      expect((await outsider.request.delete(photoPath, { headers: { origin } })).ok()).toBe(false);
      expect((await owner.request.get(photoPath)).status()).toBe(200);
      expect((await admin.request.get(photoPath)).status()).toBe(404);
      expect((await guest.request.get(photoPath)).status()).toBe(404);
      expect((await cashier.request.put(photoPath, options)).status()).toBe(403);
      expect((await owner.request.delete(photoPath, { headers: { origin } })).ok()).toBe(true);
      expect((await owner.request.get(photoPath)).status()).toBe(404);

      await admin.goto("/admin?bagian=pelanggan&q=" + encodeURIComponent(other.username));
      const row = admin.getByRole("row").filter({ hasText: other.username });
      await row.getByRole("button", { name: "Perpanjang", exact: true }).click();
      const renewal = admin.getByRole("dialog", { name: "Perpanjang " + other.name });
      const renewalPlan = renewal.locator('select[name="planId"]');
      await expect(renewalPlan).toBeVisible();
      await renewalPlan.selectOption({ label: plan.name });
      await expect(renewalPlan.locator("option:checked")).toHaveText(plan.name);
      await renewal.getByLabel("Pembayaran diterima", { exact: true }).check();
      const renewalRoute = (url: URL) => url.pathname === "/admin";
      let successful = 0;
      await admin.route(renewalRoute, async route => {
        if (route.request().method() !== "POST") return route.continue();
        const responses = await Promise.all([route.fetch({ maxRedirects: 0 }), route.fetch({ maxRedirects: 0 })]);
        successful = responses.filter(success).length;
        await route.fulfill({ response: responses[0] });
      });
      try {
        await renewal.getByRole("button", { name: "Perpanjang", exact: true }).click();
        await expect(admin.getByRole("status").filter({ hasText: "Perubahan tersimpan." })).toBeVisible();
        expect(successful).toBe(2);
      } finally { await admin.unroute(renewalRoute); }
      await admin.goto("/admin?bagian=riwayat&q=" + encodeURIComponent(other.slug));
      await expect(admin.getByText(other.name + " · " + plan.name, { exact: false })).toHaveCount(1);
      await expect(admin.getByText(other.name + " · " + short.name, { exact: false })).toHaveCount(1);
      const exportHref = (await link(admin, "Ekspor CSV").getAttribute("href"))!;
      const csv = await admin.request.get(exportHref);
      expect(csv.status()).toBe(200);
      expect(await csv.text()).toContain(other.name);
      expect((await outsider.request.get(exportHref)).status()).toBe(403);
      await outsider.goto("/dashboard");
      await expect(outsider.getByText(/Langganan berakhir dalam/)).toHaveCount(0);

      await admin.goto("/admin?bagian=pelanggan&q=" + encodeURIComponent(other.username));
      await row.getByRole("button", { name: "Detail akun" }).click();
      const account = admin.getByRole("dialog", { name: "Pengaturan akun " + other.name });
      await account.getByRole("button", {name:"Reset kata sandi",exact:true}).click();
      await expect(account.getByText(other.username,{exact:true}).last()).toBeVisible();
      await account.getByLabel("Saya mengonfirmasi tindakan ini.").check();
      await admin.setViewportSize(mobile);
      let requests = 0;
      const count = (request: Request) => {
        if (request.method() === "POST" && request.headers()["next-action"] && new URL(request.url()).pathname === "/admin") requests++;
      };
      admin.on("request", count);
      try {
        await account.locator("form.order-admin-account-form").evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); });
        const result = account.locator(".order-admin-account-result");
        await expect(result.getByRole("status")).toHaveText("Email dijadwalkan. Status pengiriman: Menunggu.");
        await expect(account.locator("form.order-admin-account-form")).toHaveCount(0);
        await expect(account.getByRole("region", {name:"Kata sandi sementara"})).toHaveCount(0);
        expect(requests).toBe(1);
        await expect(admin.locator("dialog[open]")).toHaveCount(1);
        await result.getByRole("button", {name:"Tutup",exact:true}).click();
        await expect(account).not.toBeVisible();
        await row.getByRole("button", {name:"Detail akun"}).click();
        await expect(account.locator("form.order-admin-account-form")).toBeVisible();
        await expect(account.getByText("Menunggu reset", {exact:true})).toBeVisible();
        await expect(account.getByText("Pengiriman email kata sandi: Menunggu pengiriman", {exact:true})).toBeVisible();
        await expect(account.getByRole("button", {name:"Kirim ulang email reset kata sandi"})).toBeVisible();
        expect(requests).toBe(1);
        await account.getByRole("button", {name:"Tutup",exact:true}).click();
      } finally { admin.off("request", count); }
      await outsider.goto("/dashboard");
      await expect(outsider).toHaveURL(/\/dashboard$/);
      const recoveryContext = await browser.newContext({baseURL:origin,viewport:mobile});
      contexts.push(recoveryContext);
      const recoveryPage=await recoveryContext.newPage();
      const resetPassword=await completeEmailRecovery(recoveryPage,other.username,"reset");
      await login(recoveryPage,other.username,resetPassword);
      await expect(recoveryPage).toHaveURL(/\/dashboard$/);
      await expect.poll(async () => {
        await outsider.goto("/dashboard");
        return new URL(outsider.url()).pathname;
      }).toBe("/login");
    });

    finish();
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
}
