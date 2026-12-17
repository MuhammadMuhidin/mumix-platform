import { expect, test, type APIResponse, type Browser, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { openToken, type LinkPurpose, type Purpose } from "../../src/shared/password-email/index.mjs";

export const origin = "http://localhost:3140";
export const mobile = { width: 390, height: 844 };
export const viewports = [{ width: 360, height: 800 }, mobile, { width: 768, height: 1024 }, { width: 1440, height: 900 }];
export const nonce = () => randomBytes(5).toString("hex");
export const password = () => randomBytes(24).toString("hex");
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
export const section = (page: Page, name: string) => page.locator("section").filter({ has: page.getByRole("heading", { name, exact: true }) });
export async function login(page: Page, username: string, secret: string, area: "customer" | "admin" = "customer") {
  await page.goto(area === "admin" ? "/login?area=admin" : "/login");
  await page.getByLabel("Email atau nama pengguna", { exact: true }).fill(username);
  await page.getByLabel("Kata sandi", { exact: true }).fill(secret);
  await button(page, "Masuk").click();
}
export async function loginAdmin(page: Page, scope: "layout" | "lifecycle" = "layout") {
  const username = scope === "lifecycle" ? process.env.E2E_LIFECYCLE_ADMIN_USERNAME : process.env.E2E_ADMIN_USERNAME;
  const secret = scope === "lifecycle" ? process.env.E2E_LIFECYCLE_ADMIN_PASSWORD : process.env.E2E_ADMIN_PASSWORD;
  if (!username || !secret) throw new Error("Disposable admin fixture required; run tests/e2e/run.sh");
  await login(page, username, secret, "admin");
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

export function queuedPasswordToken(email: string, purpose: LinkPurpose) {
  const key = process.env.ORDER_TEST_SMTP_OUTBOX_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) throw new Error("Disposable Order outbox fixture required");
  const database = process.env.ORDER_TEST_DATABASE ?? "order";
  if (database !== "order" && database !== "order_lifecycle") throw new Error("Unexpected Order fixture");
  const row = execFileSync("bash", [
    "infra/local.sh", "exec", "-T", "postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1",
    "-U", "postgres", "-d", database, "-v", "email=" + email, "-v", "purpose=" + purpose,
  ], {
    encoding: "utf8",
    input: `SELECT row_to_json(r) FROM (
      SELECT o.id, o.payload, t.account_id, t.expires_at
      FROM customer_password_outbox o JOIN customer_password_tokens t ON t.id=o.id
      JOIN accounts a ON a.id=t.account_id
      WHERE COALESCE(t.target_email,a.username)=:'email' AND t.purpose=:'purpose' AND o.status='queued'
      ORDER BY t.issued_at DESC LIMIT 1
    ) r;`,
  }).trim();
  if (!row) throw new Error("Missing queued Order fixture mail");
  const { id, payload, account_id, expires_at } = JSON.parse(row);
  return openToken(payload, key, { product: "order", purpose, jobId: id, accountId: account_id, email, expiresAt: new Date(expires_at) });
}

export async function completeEmailRecovery(page: Page, email: string, purpose: Purpose, capture = false) {
  const token = queuedPasswordToken(email, purpose);
  const response = await page.goto("/login/pengaturan-kata-sandi?tujuan=" + purpose + "#" + token);
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response?.headers()["cache-control"]).toContain("no-store");
  await expect(page.getByRole("heading", { name: purpose === "setup" ? "Atur kata sandi" : "Reset kata sandi" })).toBeVisible();
  await expect(page).toHaveURL(/\/login\/pengaturan-kata-sandi\?tujuan=(setup|reset)$/);
  await expect(page.getByLabel("Kata sandi saat ini", { exact: true })).toHaveCount(0);
  if (capture) await inspectLayout(page, "setup-password");
  const secret = password();
  const first = page.getByLabel("Kata sandi baru", { exact: true });
  const second = page.getByLabel("Ulangi kata sandi", { exact: true });
  await first.fill(email);
  await second.fill(email);
  await button(page, "Simpan kata sandi").click();
  await expect(page.locator(".mumix-auth-card").getByRole("alert")).toHaveText("Gunakan kata sandi baru yang berbeda dari kata sandi lama dan email akun.");
  await first.fill(secret);
  await second.fill(password());
  await button(page, "Simpan kata sandi").click();
  await expect(page.locator(".mumix-auth-card").getByRole("alert")).toHaveText("Konfirmasi kata sandi harus sama.");
  await second.fill(secret);
  for (const [label, field] of [["kata sandi baru", first], ["ulangi kata sandi", second]] as const) {
    const before = await field.boundingBox();
    await expect(field).toHaveAttribute("type", "password");
    await button(page, "Tampilkan " + label).click();
    await expect(field).toHaveAttribute("type", "text");
    await expect(field).toHaveValue(secret);
    expect(await field.boundingBox()).toEqual(before);
    await button(page, "Sembunyikan " + label).click();
    await expect(field).toHaveAttribute("type", "password");
  }
  await noOverflow(page);
  await button(page, "Simpan kata sandi").click();
  await expect(page).toHaveURL(purpose === "setup" ? /\/login\?password=setup$/ : /\/login\?password=changed$/);
  const replay = await page.request.post("/api/password-recovery", {
    headers: { Origin: origin },
    data: { token, password: secret, confirmation: secret },
  });
  expect(replay.status()).toBe(400);
  expect(await replay.json()).toEqual({ status: "invalid" });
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
  const userField = form.getByLabel("Email pemilik");
  // Exercise native HTML constraints before provisioning, not just the server path.
  await slugField.fill("invalid--slug");
  expect(await slugField.evaluate((el: HTMLInputElement) => el.validity.patternMismatch)).toBe(true);
  await slugField.fill(slug);
  expect(await slugField.evaluate((el: HTMLInputElement) => el.checkValidity())).toBe(true);
  await userField.fill("invalid username");
  expect(await userField.evaluate((el: HTMLInputElement) => el.validity.typeMismatch)).toBe(true);
  await userField.fill(username);
  expect(await userField.evaluate((el: HTMLInputElement) => el.checkValidity())).toBe(true);
  expect(await form.locator("form").evaluate((el: HTMLFormElement) => el.checkValidity())).toBe(true);
  await form.getByRole("button", { name: "Buat akun", exact: true }).click();
  await expect(form.getByRole("status")).toHaveText("Akun dibuat. Langganan menunggu aktivasi.");
  await expect(form.getByText("Menunggu pengiriman", { exact: true })).toBeVisible();
  await expect(form.getByRole("region", { name: "Kata sandi sementara" })).toHaveCount(0);
  await admin.goto("/admin?bagian=pelanggan&q=" + encodeURIComponent(username));
  await expect(admin.getByText(slug + " · " + username)).toBeVisible();
  const context = await browser.newContext({ baseURL: origin, viewport: mobile });
  try {
    const page = await context.newPage();
    observe?.(page);
    const secret = await completeEmailRecovery(page, username, "setup", capture);
    await login(page, username, secret);
    await expect(page).toHaveURL(/\/dashboard(?:[/?]|$)/);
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
