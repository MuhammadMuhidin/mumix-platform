import { test, expect, type Page } from "@playwright/test";
import { completeEmailRecovery, createPlan, login, loginAdmin, mobile, nonce, origin, provisionOwner, queuedPasswordToken } from "./support";

function adminFixture() {
  const username = process.env.E2E_ADMIN_USERNAME;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!username || !password) throw new Error("Use tests/e2e/run.sh with a disposable stack.");
  return { username, password };
}
async function fieldStyle(page: Page, label: string) {
  const field = page.getByLabel(label, { exact: true });
  const wrapper = page.locator(".mumix-password-field").filter({ has: field });
  await expect(field).toBeVisible();
  await expect(wrapper.getByRole("button")).toBeVisible();
  return wrapper.evaluate(el => {
    const input = el.querySelector("input")!;
    const button = el.querySelector("button")!;
    const icon = button.querySelector("svg")!;
    const i = getComputedStyle(input), b = getComputedStyle(button), s = getComputedStyle(icon);
    return { input: [i.height, i.padding, i.borderRadius, i.borderColor, i.backgroundColor, i.fontSize, i.lineHeight],
      toggle: [b.position, b.width, b.height, b.padding, b.borderRadius, b.backgroundColor, b.color, b.borderTopWidth],
      icon: [s.width, s.height] };
  });
}
async function assertToggle(page: Page, label: string, width: number) {
  const field = page.getByLabel(label, { exact: true });
  const toggle = page.locator(".mumix-password-field").filter({ has: field }).getByRole("button");
  const value = "fixture-password-123!";
  await expect(field).toHaveAttribute("type", "password");
  await expect(toggle).toHaveAccessibleName("Tampilkan " + label.toLowerCase());
  await field.fill(value);
  const original = await field.boundingBox(), icon = await toggle.boundingBox();
  if (!original || !icon) throw new Error("Password controls must be measurable");
  for (const visible of [true, false]) {
    await toggle.click();
    await expect(field).toHaveAttribute("type", visible ? "text" : "password");
    await expect(toggle).toHaveAttribute("aria-pressed", String(visible));
    await expect(toggle).toHaveAccessibleName((visible ? "Sembunyikan " : "Tampilkan ") + label.toLowerCase());
    await expect(field).toHaveValue(value);
    const next = await field.boundingBox(), nextIcon = await toggle.boundingBox();
    if (!next || !nextIcon) throw new Error("Password controls disappeared");
    for (const key of ["x", "y", "width", "height"] as const) {
      expect(Math.abs(next[key] - original[key])).toBeLessThanOrEqual(1);
      expect(Math.abs(nextIcon[key] - icon[key])).toBeLessThanOrEqual(1);
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
}
for (const width of [360, 390, 1440]) {
  test("login password reveal keeps layout and resets on reload at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
    await assertToggle(page, "Kata sandi", width);
    await page.reload();
    await expect(page.getByLabel("Kata sandi", { exact: true })).toHaveAttribute("type", "password");
  });
  test("authenticated password form matches login controls at " + width, async ({ page }) => {
    const fixture = adminFixture();
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login?area=admin");
    const expected = await fieldStyle(page, "Kata sandi");
    expect(expected.input[0]).toBe("48px");
    expect(expected.toggle.slice(0, 3)).toEqual(["absolute", "44px", "44px"]);
    expect(expected.icon).toEqual(["18px", "18px"]);
    await page.getByLabel("Email atau nama pengguna", { exact: true }).fill(fixture.username);
    await page.getByLabel("Kata sandi", { exact: true }).fill(fixture.password);
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    await expect(page).toHaveURL(/\/admin(?:[/?]|$)/);
    await page.getByLabel("Buka menu akun").click();
    await page.getByRole("link", { name: "Ganti kata sandi", exact: true }).click();
    await expect(page).toHaveURL(/\/change-password\?area=admin$/);
    await expect(page.locator(".mumix-shared-dashboard .mumix-auth-card")).toBeVisible();
    await expect(page.getByLabel("Buka menu akun")).toBeVisible();
    for (const label of ["Kata sandi saat ini", "Kata sandi baru", "Ulangi kata sandi"]) {
      expect(await fieldStyle(page, label)).toEqual(expected);
      await assertToggle(page, label, width);
    }
    const card = page.locator(".mumix-auth-card");
    await expect(card.getByRole("button", { name: "Simpan kata sandi", exact: true })).toBeVisible();
    await expect(card.getByRole("button", { name: "Keluar", exact: true })).toHaveCount(0);
    await expect(page).toHaveURL(/\/change-password\?area=admin$/);
    await card.getByRole("link", { name: "Batal", exact: true }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/login?area=admin");
    await expect(page).toHaveURL(/\/admin$/);
  });
}
test("anonymous sessions cannot access privileged pages", async ({ page }) => {
  for (const path of ["/admin", "/dashboard", "/dashboard/manage", "/dashboard/orders", "/dashboard/reports", "/change-password"]) {
    await page.goto(path);
    await expect(page).toHaveURL(path === "/admin" ? /\/login\?area=admin$/ : /\/login\?area=customer$/);
    await expect(page.getByRole("heading", { name: "Masuk ke akun" })).toBeVisible();
  }
});
test("forgot password is available from login and guards request origin", async ({ page }) => {
  await page.goto("/login");
  const field = page.getByLabel("Kata sandi", { exact: true });
  const link = page.getByRole("link", { name: "Lupa kata sandi?" });
  const submit = page.getByRole("button", { name: "Masuk", exact: true });
  const [a,b,c] = await Promise.all([field.boundingBox(),link.boundingBox(),submit.boundingBox()]);
  expect(a && b && c && a.y < b.y && b.y < c.y).toBe(true);
  await link.click();
  await expect(page.getByRole("heading", { name: "Lupa kata sandi" })).toBeVisible();
  const email = page.getByLabel("Email", { exact: true });
  await email.fill("wrong-address");
  expect(await email.evaluate((input:HTMLInputElement) => input.validity.typeMismatch)).toBe(true);
  await email.fill("order-fixture-missing@example.test");
  const rejected = await page.request.post("/api/password-recovery", {
    headers: { Origin: "https://invalid.example.test" },
    data: { email: "order-fixture-missing@example.test" },
  });
  expect(rejected.status()).toBe(403);
  await page.getByRole("button", { name: "Kirim tautan reset" }).click();
  await expect(page.getByRole("status")).toHaveText("Jika email tersebut memenuhi syarat, tautan reset kata sandi akan dikirim.");
  await page.getByRole("link", { name: "Kembali ke halaman masuk" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("owner email setup and admin reset preserve entitlement and revoke old sessions", async ({ page: admin, browser }) => {
  const suffix = nonce();
  const email = `recovery+${suffix}@example.test`;
  await loginAdmin(admin);
  const plan = await createPlan(admin, `Paket pemulihan ${suffix}`, 30, 50000);
  const owner = await provisionOwner(admin, browser, plan, `Outlet ${suffix}`, `recovery-${suffix}`, email, undefined, false);
  const recovery = await browser.newContext({ baseURL: origin, viewport: mobile });
  try {
    await admin.goto("/admin?bagian=pelanggan&q=" + encodeURIComponent(email));
    const row = admin.getByRole("row").filter({ hasText: email });
    await row.getByRole("button", { name: "Detail akun" }).click();
    const account = admin.getByRole("dialog", { name: "Pengaturan akun " + owner.name });
    await expect(account.getByRole("button", { name: "Perbarui status kata sandi" })).toHaveCount(0);
    await account.getByRole("button", { name: "Reset kata sandi", exact: true }).click();
    await expect(account.getByText(email, { exact: true }).last()).toBeVisible();
    await account.getByLabel("Saya mengonfirmasi tindakan ini.").check();
    await account.locator("form.order-admin-account-form").evaluate((form: HTMLFormElement) => form.requestSubmit());
    await expect(account.getByRole("status")).toHaveText("Email dijadwalkan. Status pengiriman: Menunggu.");
    await expect(account.getByRole("region", { name: "Kata sandi sementara" })).toHaveCount(0);
    await owner.page.goto("/dashboard/subscription");
    await expect(owner.page.getByRole("heading", { name: plan.name, exact: true })).toBeVisible();

    const resetTab = await admin.context().newPage();
    const newPassword = await completeEmailRecovery(resetTab, email, "reset");
    await login(resetTab, email, newPassword);
    await expect(resetTab).toHaveURL(/\/dashboard$/);
    const adminCookie = (await admin.context().cookies()).find(c => c.name === "__Host-order-admin-session");
    expect(adminCookie?.httpOnly && adminCookie.secure).toBe(true);
    expect((await admin.context().cookies()).some(c => c.name === "__Host-order-customer-session")).toBe(true);
    await resetTab.getByLabel("Buka menu akun").click();
    await resetTab.getByRole("button", {name:"Keluar", exact:true}).click();
    await expect(resetTab).toHaveURL(/\/login\?area=customer$/);
    await admin.reload();
    await expect(admin).toHaveURL(/\/admin(?:[/?]|$)/);
    await login(resetTab, email, newPassword);
    await expect(resetTab).toHaveURL(/\/dashboard$/);
    const customerCookie = (await admin.context().cookies()).find(c => c.name === "__Host-order-customer-session");
    expect(customerCookie?.value).toBeTruthy();
    await admin.getByLabel("Buka menu akun").click();
    await admin.getByRole("button", {name:"Keluar", exact:true}).click();
    await expect(admin).toHaveURL(/\/login\?area=admin$/);
    expect((await admin.context().cookies()).find(c => c.name === "__Host-order-customer-session")?.value).toBe(customerCookie?.value);
    await resetTab.reload();
    await expect(resetTab).toHaveURL(/\/dashboard$/);
    await resetTab.close();
    const page = await recovery.newPage();
    await page.goto("/login");
    await owner.page.goto("/dashboard");
    await expect(owner.page).toHaveURL(/\/login\?area=customer$/);
    await login(page, email, newPassword);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/dashboard/subscription");
    await expect(page.getByRole("heading", { name: plan.name, exact: true })).toBeVisible();
  } finally {
    await Promise.all([owner.context.close(), recovery.close()]);
  }
});

test('direct recovery link hydrates and removes the secret fragment', async ({page}) => {
  const path = '/login/pengaturan-kata-sandi';
  for (const purpose of ['setup', 'reset']) {
    const token = 'a'.repeat(64); // Synthetic, never submitted.
    await page.goto(path + '?tujuan=' + purpose + '#' + token);
    await expect(page.getByRole('heading', {name: purpose === 'setup' ? 'Atur kata sandi' : 'Reset kata sandi', exact: true})).toBeVisible();
    await expect(page.getByLabel('Kata sandi baru', {exact:true})).toBeVisible();
    await expect(page.getByLabel('Ulangi kata sandi', {exact:true})).toBeVisible();
    await expect(page.getByText('Memuat…', {exact:true})).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  }
  await page.goto(path + '?tujuan=reset');
  await expect(page.locator('.mumix-auth-card').getByRole('alert')).toHaveText('Tautan tidak valid atau sudah digunakan.');
  await expect(page.getByRole('link', {name:'Minta tautan baru'})).toBeVisible();
  await expect(page.getByLabel('Kata sandi baru', {exact:true})).toHaveCount(0);
});

test("konfirmasi email mempertahankan akses dan paket sampai pelanggan mengonfirmasi", async ({ page: admin, browser }) => {
  const suffix = nonce();
  const email = `existing-${suffix}@example.test`;
  const newEmail = `confirmed-${suffix}@example.test`;
  await loginAdmin(admin);
  const plan = await createPlan(admin, `Paket perubahan email ${suffix}`, 30, 50000);
  const owner = await provisionOwner(admin, browser, plan, `Outlet ${suffix}`, `confirm-${suffix}`, email);
  const tab = await admin.context().newPage();
  try {
    await admin.goto("/admin?bagian=pelanggan&q=" + encodeURIComponent(email));
    const row = admin.getByRole("row").filter({ hasText: email });
    await row.getByRole("button", { name: "Detail akun" }).click();
    const dialog = admin.getByRole("dialog", { name: "Pengaturan akun " + owner.name });
    await dialog.getByRole("button", { name: "Ubah email pelanggan", exact: true }).click();
    await dialog.getByLabel("Email baru").fill(newEmail);
    await dialog.getByLabel("Saya mengonfirmasi tindakan ini.").check();
    await dialog.getByRole("button", { name: "Ubah email pelanggan", exact: true }).click();
    await expect(dialog.getByRole("status")).toHaveText("Konfirmasi perubahan email masuk antrean.");
    await owner.page.reload();
    await expect(owner.page).toHaveURL(/\/dashboard(?:\/|$)/);
    const token = queuedPasswordToken(newEmail, "email-change");
    expect((await tab.request.get("/api/password-recovery?operation=confirm-email")).status()).toBe(405);
    await tab.goto("/login/konfirmasi-email?tujuan=email-change#" + token);
    await expect(tab.getByRole("button", { name: "Konfirmasi email", exact: true })).toBeVisible();
    await tab.getByRole("button", { name: "Konfirmasi email", exact: true }).click();
    await expect(tab).toHaveURL(/\/login\?email=changed$/);
    expect((await tab.request.post("/api/password-recovery", {
      headers: { Origin: origin }, data: { operation: "confirm-email", token },
    })).status()).toBe(400);
    await owner.page.goto("/dashboard");
    await expect(owner.page).toHaveURL(/\/login\?area=customer$/);
    await login(tab, newEmail, owner.secret);
    await expect(tab).toHaveURL(/\/dashboard$/);
    await tab.goto("/dashboard/subscription");
    await expect(tab.getByRole("heading", { name: plan.name, exact: true })).toBeVisible();
    await admin.reload();
    await expect(admin).toHaveURL(/\/admin(?:\?|$)/);
  } finally {
    await tab.close();
    await owner.context.close();
  }
});

test("unified login detects administrator from credentials", async ({ page }) => {
  const { username, password } = adminFixture();
  await page.goto("/login");
  await expect(page.getByRole("link", {name:/Masuk admin|Masuk pelanggan/i})).toHaveCount(0);
  await page.getByLabel("Email atau nama pengguna", {exact:true}).fill(username);
  await page.getByLabel("Kata sandi", {exact:true}).fill(password);
  await page.getByRole("button", {name:"Masuk", exact:true}).click();
  await expect(page).toHaveURL(/\/admin(?:[/?]|$)/);
  await page.goto("/");
  await expect(page.getByRole("link",{name:"Dashboard",exact:true})).toHaveAttribute("href","/admin");
  await page.goto("/login");
  await expect(page).toHaveURL(/\/admin$/);
  const tab=await page.context().newPage();
  try {await tab.goto("/login");await expect(tab).toHaveURL(/\/admin$/);await tab.goto("/login?area=customer");await expect(tab.getByRole("heading",{name:"Masuk ke akun"})).toBeVisible();} finally {await tab.close();}
});
