import { expect, test, type APIResponse, type Browser, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";

export const origin = "http://localhost:3140";
export const mobile = { width: 390, height: 844 };
export const viewports = [{ width: 360, height: 800 }, mobile, { width: 768, height: 1024 }, { width: 1440, height: 900 }];
export const nonce = () => randomBytes(5).toString("hex");
export const password = () => randomBytes(24).toString("hex");
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
export const section = (page: Page, name: string) => page.locator("section").filter({ has: page.getByRole("heading", { name, exact: true }) });
export async function login(page: Page, username: string, secret: string) {
  await page.goto("/login");
  await page.getByLabel("Nama pengguna", { exact: true }).fill(username);
  await page.getByLabel("Kata sandi", { exact: true }).fill(secret);
  await button(page, "Masuk").click();
}
export async function loginAdmin(page: Page, scope: "layout" | "lifecycle" = "layout") {
  const username = scope === "lifecycle" ? process.env.E2E_LIFECYCLE_ADMIN_USERNAME : process.env.E2E_ADMIN_USERNAME;
  const secret = scope === "lifecycle" ? process.env.E2E_LIFECYCLE_ADMIN_PASSWORD : process.env.E2E_ADMIN_PASSWORD;
  if (!username || !secret) throw new Error("Disposable admin fixture required; run tests/e2e/run.sh");
  await login(page, username, secret);
  await expect(page).toHaveURL(/\/admin(?:[/?]|$)/);
}
export async function noOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}
export async function inspectLayout(page: Page, name: string) {
  const original = page.viewportSize();
  try {
    for (const size of viewports) {
      await page.setViewportSize(size);
      await noOverflow(page);
      await page.screenshot({ path: test.info().outputPath(name + "-" + size.width + ".jpg"), type: "jpeg", quality: 68 });
    }
  } finally {
    if (original) await page.setViewportSize(original);
  }
}
export async function temporaryCredential(page: Page) {
  const region = page.getByRole("region", { name: "Kata sandi sementara" });
  await expect(region).toBeVisible();
  await region.getByRole("button", { name: "Tampilkan", exact: true }).click();
  const value = await region.getByText(/^[0-9a-f]{64}$/).textContent();
  if (!value || !/^[0-9a-f]{64}$/.test(value)) throw new Error("Missing issued fixture credential");
  await region.getByRole("button", { name: "Tutup", exact: true }).click();
  return value;
}
export async function expectPasswordRejected(page: Page) {
  await expect(page).toHaveURL(/\/change-password\?error=1$/);
  // Next.js also renders a document-level route announcer with role="alert".
  const alert = page.locator(".mumix-auth-card").getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert).toHaveText("Kata sandi tidak valid atau tidak cocok.");
}
export async function activatePassword(page: Page, username: string, temporary: string, capture = false) {
  await login(page, username, temporary);
  await expect(page).toHaveURL(/\/change-password(?:[/?]|$)/);
  await expect(page.locator(".mumix-auth-card")).toBeVisible();
  if (capture) await inspectLayout(page, "first-password-" + username);
  await expect(page.getByLabel("Kata sandi saat ini", { exact: true })).toHaveCount(0);
  const labels = ["Kata sandi baru", "Ulangi kata sandi"];
  for (const label of labels) await page.getByLabel(label, { exact: true }).fill(temporary);
  await button(page, "Simpan kata sandi").click();
  await expectPasswordRejected(page);
  const secret = password();
  for (const label of labels) {
    const field = page.getByLabel(label, { exact: true });
    await expect(field).toHaveAttribute("type", "password");
    await field.fill(secret);
    const before = await field.boundingBox();
    await button(page, "Tampilkan " + label.toLowerCase()).click();
    await expect(field).toHaveAttribute("type", "text");
    await expect(field).toHaveValue(secret);
    expect(await field.boundingBox()).toEqual(before);
    await expect(page).toHaveURL(/\/change-password/);
    await button(page, "Sembunyikan " + label.toLowerCase()).click();
    await expect(field).toHaveAttribute("type", "password");
    await expect(field).toHaveValue(secret);
  }
  await noOverflow(page);
  await button(page, "Simpan kata sandi").click();
  await expect(page).toHaveURL(/\/dashboard(?:[/?]|$)/);
  return secret;
}
export async function createPlan(page: Page, name: string, days: number, price: number, regular?: number) {
  await page.goto("/admin?bagian=paket");
  await button(page, "+ Buat paket").click();
  const dialog = page.getByRole("dialog", { name: "Buat paket" });
  await dialog.getByLabel("Nama", { exact: true }).fill(name);
  await dialog.getByLabel("Durasi (hari)").fill(String(days));
  await dialog.getByLabel("Harga jual (rupiah)").fill(String(price));
  if (regular !== undefined) {
    await dialog.getByLabel("Harga normal (opsional)").fill(String(regular));
    await dialog.getByLabel("Paket unggulan").check();
  }
  await dialog.getByRole("button", { name: "Simpan paket" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Perubahan tersimpan." })).toBeVisible();
  return { name, days, price, selection: name + " · Rp" + price.toLocaleString("id-ID") };
}
export type Plan = Awaited<ReturnType<typeof createPlan>>;
export async function provisionOwner(admin: Page, browser: Browser, plan: Plan, name: string, slug: string, username: string, observe?: (page: Page) => void, capture = true) {
  await admin.goto("/admin?bagian=aktivasi");
  await expect(admin).toHaveURL(/\/admin\?bagian=aktivasi$/);
  const form = section(admin, "Buat akun pelanggan");
  await expect(form).toBeVisible();
  await form.getByLabel("Nama outlet").fill(name);
  const slugField = form.getByLabel("Slug permanen");
  const userField = form.getByLabel("Username pemilik");
  // Exercise native HTML constraints before provisioning, not just the server path.
  await slugField.fill("invalid--slug");
  expect(await slugField.evaluate((el: HTMLInputElement) => el.validity.patternMismatch)).toBe(true);
  await slugField.fill(slug);
  expect(await slugField.evaluate((el: HTMLInputElement) => el.checkValidity())).toBe(true);
  await userField.fill("invalid username");
  expect(await userField.evaluate((el: HTMLInputElement) => el.validity.patternMismatch)).toBe(true);
  await userField.fill(username);
  expect(await userField.evaluate((el: HTMLInputElement) => el.checkValidity())).toBe(true);
  expect(await form.locator("form").evaluate((el: HTMLFormElement) => el.checkValidity())).toBe(true);
  await form.getByRole("button", { name: "Buat akun", exact: true }).click();
  const temporary = await temporaryCredential(admin);
  await admin.goto("/admin?bagian=pelanggan&q=" + encodeURIComponent(username));
  await expect(admin.getByText(slug + " · " + username)).toBeVisible();
  const context = await browser.newContext({ baseURL: origin, viewport: mobile });
  try {
    const page = await context.newPage();
    observe?.(page);
    const secret = await activatePassword(page, username, temporary, capture);
    await expect(page.getByText("Menunggu aktivasi",{exact:true})).toBeVisible();
    const accountViewport=page.viewportSize();
    for(const size of [mobile,{width:1440,height:900}]){
      await page.setViewportSize(size);
      await page.getByLabel("Buka menu akun").click();
      const menu=page.locator(".mumix-dashboard-account");
      const subscription=menu.getByRole("link",{name:"Langganan",exact:true});
      if(size.width===1440)await subscription.press("Enter");else await subscription.click();
      await expect(menu).toHaveJSProperty("open",false);
      await expect(page).toHaveURL(/\/dashboard\/subscription$/);
      await expect(page.getByText("Belum ada paket",{exact:true})).toBeVisible();
      await page.goto("/dashboard");
    }
    if(accountViewport)await page.setViewportSize(accountViewport);
    await page.goto("/dashboard/subscription");
    const row=admin.getByRole("row").filter({hasText:username});
    await row.getByRole("button",{name:"Aktifkan",exact:true}).click();
    const activation=admin.getByRole("dialog",{name:"Aktifkan "+name});
    await activation.locator('select[name="planId"]').selectOption({label:plan.name});
    await activation.getByLabel("Pembayaran diterima",{exact:true}).check();
    await activation.getByRole("button",{name:"Aktifkan langganan",exact:true}).click();
    await expect(admin.getByRole("status").filter({hasText:"Perubahan tersimpan."})).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading",{name:plan.name,exact:true})).toBeVisible();
    await page.goto("/dashboard");
    return { context, page, secret, username, slug, name };
  } catch (error) {
    await context.close();
    throw error;
  }
}
export function success(response: APIResponse) {
  const headers = response.headers();
  const target = headers["x-action-redirect"]?.split(";")[0] ?? headers.location;
  if (!target || response.status() >= 400) return false;
  try { return new URL(target, origin).searchParams.get("success") === "1"; }
  catch { return false; }
}
