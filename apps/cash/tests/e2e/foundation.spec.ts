import { dashboardLink } from "./dashboard-navigation";
import { test, expect, type Page } from "@playwright/test";
import { syntheticAdmin, label, operator, customerPasswordToken } from "../synthetic";
import { randomBytes } from "node:crypto";
import { digest, sessionCookies } from "../../src/modules/auth/secrets";

async function expectDashboardHeader(page: Page) {
  const original = page.viewportSize();
  try {
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const header = page.locator(".mumix-dashboard-bar");
      const brand = header.locator(".mumix-dashboard-brand");
      const mark = brand.locator(".mumix-dashboard-mark");
      const account = header.getByLabel("Buka menu akun", { exact: true });
      await expect(header).toBeVisible();
      await expect(brand).toBeInViewport();
      await expect(brand).toHaveAttribute("href", "/");
      await expect(mark.locator("svg")).toBeVisible();
      await expect(mark).toHaveCSS("background-color", "rgb(36, 91, 194)");
      await expect(account).toBeInViewport();
      await expect(account).toHaveCSS("background-color", "rgb(36, 91, 194)");
      await expect(account.locator("svg")).toBeVisible();
      const label = account.locator(".mumix-dashboard-account-label");
      const hamburger = header.getByRole("button", { name: "Buka menu" });
      if (width === 390) {
        await expect(label).toBeHidden();
        await expect(hamburger).toBeVisible();
      } else {
        await expect(label).toBeVisible();
        await expect(hamburger).toBeHidden();
      }
      await account.click();
      const menu = header.locator(".mumix-dashboard-account-popover");
      await expect(menu.getByRole("link", { name: "Ganti kata sandi", exact: true })).toBeVisible();
      await expect(menu.getByRole("button", { name: "Keluar", exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(account).toBeFocused();
    }
  } finally {
    if (original) await page.setViewportSize(original);
  }
}

async function expectHomeSession(page: Page, destination: "/admin" | "/dashboard") {
  await expectDashboardHeader(page);
  await page.locator(".mumix-dashboard-brand").click();
  await expect(page).toHaveURL(new URL("/", process.env.APP_ORIGIN!).href);
  if (destination === "/admin") {
    await expect(page.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("href","/admin");
    await page.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/login");
    await expect(page).toHaveURL(/\/admin$/);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Ringkasan" })).toBeVisible();
    const tab = await page.context().newPage();
    try { await tab.goto("/login");
      await expect(tab).toHaveURL(/\/admin$/);
      await tab.goto("/login?area=customer");
      await expect(tab.getByRole("heading",{name:"Masuk ke akun"})).toBeVisible();
    } finally { await tab.close(); }
    return;
  }
  const dashboard = page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Dashboard", exact: true });
  await expect(dashboard).toHaveCount(1);
  await expect(dashboard).toHaveAttribute("href", destination);
  await dashboard.click();
  await expect(page).toHaveURL(new RegExp(destination + "$"));
  await page.goto("/login");
  await expect(page).toHaveURL(new RegExp(destination + "$"));
  await page.reload();
  await expect(page).toHaveURL(new RegExp(destination + "$"));
  const tab = await page.context().newPage();
  try {
    await tab.goto("/login");
    await expect(tab).toHaveURL(new RegExp(destination + "$"));
  } finally {
    await tab.close();
  }
}

async function findAdminRecord(page: Page, text: string, nextLabel: string) {
  // Read the committed list after submission. Repeated suites can fill several pages.
  await page.reload();
  const summary = page.locator(".cash-admin-card").filter({ has: page.getByRole("heading", { name: text, exact: true }) });
  const next = page.getByRole("link", { name: nextLabel, exact: true });
  const records = page.getByRole("heading", {
    name: /^(Daftar paket|Daftar pelanggan|Masa aktif pelanggan)$/,
  });
  await expect(records).toBeVisible();
  while (!(await summary.count()) && (await next.count())) {
    const href = await next.getAttribute("href");
    if (!href) break;
    await page.goto(new URL(href, page.url()).href);
    await expect(records).toBeVisible();
  }
  await expect(summary).toBeVisible();
}
test("admin membuat pelanggan, aktivasi, publikasi, reset, suspensi dan pemulihan", async ({
  browser,
  page,
}) => {
  const admin = await syntheticAdmin(),
    email = label() + "@example.invalid",
    name = "Kas " + label(),
    slug = "kas-" + label(),
    plan = "Paket " + label();
  const pass = randomBytes(25).toString("hex");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(admin.email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(admin.password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Ringkasan" }),
  ).toBeVisible();
  await expectHomeSession(page, "/admin");
  await dashboardLink(page, "Paket Langganan");
  await page.getByRole("button", { name: "+ Paket", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Paket baru" });
  await form.getByLabel("Nama paket").fill(plan);
  await form.getByLabel("Durasi (hari)").fill("7");
  await form.getByLabel("Harga (rupiah)").fill("100");
  await form.getByLabel("Deskripsi paket", { exact: false }).fill("Paket untuk kas uji.");
  await page.getByRole("button", { name: "Simpan paket" }).click();
  await expect(form.locator("output")).toHaveText("Paket berhasil dibuat.");
  await form.getByRole("button", { name: "Tutup", exact: true }).click();
  await findAdminRecord(page, plan, "Berikutnya");
  const planRecord = page.locator(".cash-admin-card").filter({ has: page.getByRole("heading", { name: plan, exact: true }) });
  await planRecord.getByRole("button", { name: "Edit paket" }).click();
  const edit = page.getByRole("dialog", { name: "Edit " + plan });
  await expect(edit.getByLabel("Deskripsi paket", { exact: false })).toHaveValue("Paket untuk kas uji.");
  await edit.getByRole("button", { name: "Tutup", exact: true }).click();
  const storefront = await page.context().newPage();
  try {
    for (const width of [390, 1440]) {
      await storefront.setViewportSize({width,height:844});
      await storefront.goto("/");
      const card = storefront.locator(".mumix-subscription-card").filter({has:storefront.getByRole("heading",{name:plan,exact:true})});
      const trigger = card.getByRole("button",{name:"Lihat detail yang didapat"});
      await trigger.click();
      const details = storefront.getByRole("dialog",{name:"Detail yang didapat"});
      await expect(details).toBeVisible();
      await expect(details.getByRole("button")).toHaveCount(1);
      await details.getByRole("button",{name:"Tutup",exact:true}).click();
      await expect(details).not.toBeVisible();
      await expect(trigger).toBeFocused();
      await trigger.click();
      await storefront.keyboard.press("Escape");
      await expect(details).not.toBeVisible();
      await expect(trigger).toBeFocused();
    }
  } finally {
    await storefront.close();
  }
  await dashboardLink(page, "Pelanggan");
  await expect(page).toHaveURL(/[?]bagian=pelanggan$/);
  await page.getByRole("button", { name: "+ Pelanggan", exact: true }).click();
  await page.getByLabel("Email pelanggan").fill(email);
  await page.getByRole("button", { name: "Buat pelanggan" }).click();
  await expect(page.getByRole("status")).toContainText("Email pengaturan kata sandi masuk antrean.");
  await expect(page.getByRole("region",{name:"Kata sandi sementara"})).toHaveCount(0);
  const setupToken = await customerPasswordToken(email, 'setup');
  await page.getByRole("dialog", { name: "Buat akun pelanggan" }).getByRole("button", { name: "Tutup" }).click();
  await findAdminRecord(page, email, "Berikutnya");
  await dashboardLink(page, "Langganan");
  await expect(page).toHaveURL(/[?]bagian=langganan$/);
  await findAdminRecord(page, email, "Berikutnya");
  const section = page.locator(".cash-admin-card").filter({ has: page.getByRole("heading", { name: email, exact: true }) });
  await section.getByRole("button", { name: "Aktifkan", exact: true }).click();
  const subscription = page.getByRole("dialog", { name: "Langganan " + email });
  const option = subscription.getByLabel("Paket langganan").locator("option").filter({ hasText: plan });
  await subscription.getByLabel("Paket langganan").selectOption(await option.getAttribute("value") ?? "");
  await subscription.getByRole("button", { name: "Aktifkan", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Konfirmasi", exact: true })
    .click();
  await expect(section.getByRole("button", { name: "Perpanjang", exact: true }).first()).toBeAttached();
  await subscription.getByRole("button", { name: "Tutup", exact: true }).click();
  await expect(section.locator(".cash-admin-data")).toContainText("Aktif");
  await section.getByRole("link", { name: "Riwayat" }).click();
  await expect(page.getByRole("heading", { name: "Riwayat langganan" })).toBeVisible();
  await expect(page.getByText("Aktivasi", { exact: true })).toBeVisible();
  const customer = await browser.newContext({
    baseURL: process.env.APP_ORIGIN,
    viewport: { width: 390, height: 844 },
  });
  const cp = await customer.newPage();
  await cp.goto("/login");
  await expect(cp.getByText("Gunakan kode aktivasi lama",{exact:true})).toHaveCount(0);
  await expect(cp.getByRole("button",{name:"Masuk",exact:true})).toHaveCount(1);
  await expect(cp.getByRole("link",{name:"Lupa kata sandi?"})).toBeVisible();
  const setupResponse = await cp.goto("/login/pengaturan-kata-sandi?tujuan=setup#" + setupToken);
  expect(setupResponse?.headers()["cache-control"]).toContain("no-store");
  expect(setupResponse?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(cp.getByRole("heading",{name:"Atur kata sandi"})).toBeVisible();
  await expect(cp.getByLabel("Kata sandi saat ini",{exact:true})).toHaveCount(0);
  await cp.getByLabel("Kata sandi baru",{exact:true}).fill(pass);
  await cp.getByLabel("Ulangi kata sandi",{exact:true}).fill(pass);
  await cp.getByRole("button",{name:"Simpan kata sandi",exact:true}).click();
  await expect(cp).toHaveURL(/\/login\?password=setup$/);
  await cp.getByLabel("Email",{exact:true}).fill(email);
  await cp.getByLabel("Kata sandi",{exact:true}).fill(pass);
  await cp.getByRole("button",{name:"Masuk",exact:true}).click();
  await expect(cp.getByRole("heading", { name: "Kas saya" })).toBeVisible();
  await expectHomeSession(cp, "/dashboard");
  await dashboardLink(cp, "Transparansi");
  await cp.getByRole("button",{name:"Atur identitas kas"}).click();
  await cp.getByLabel("Nama kas untuk publik").fill(name);
  await cp.getByLabel("Slug portal").fill(slug);
  await cp.getByRole("button", { name: "Simpan identitas" }).click();
  await expect(cp.getByRole("dialog",{name:/identitas kas/}).getByRole("status")).toContainText("tersimpan");
  await cp.getByRole("dialog",{name:/identitas kas/}).getByRole("button",{name:"Tutup"}).click();
  await cp.getByRole("button", { name: "Publikasikan portal" }).click();
  await cp
    .getByRole("dialog")
    .getByRole("button", { name: "Konfirmasi", exact: true })
    .click();
  await expect(
    cp.getByRole("link", { name: "Lihat portal publik" }),
  ).toBeVisible();
  expect(
    await cp.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  const portal = await browser.newPage({ baseURL: process.env.APP_ORIGIN });
  await portal.goto("/member/" + slug);
  await expect(portal.getByRole("heading", { name })).toBeVisible();
  expect(
    (await portal.request.get("/api/public/" + slug)).headers()[
      "cache-control"
    ],
  ).toContain("no-store");
  await dashboardLink(page, "Pelanggan");
  await expect(page).toHaveURL(/[?]bagian=pelanggan$/);
  await findAdminRecord(page, email, "Berikutnya");
  await section.getByRole("button", { name: "Lihat detail pelanggan" }).click();
  const details = page.getByRole("dialog", { name: email });
  const viewportBeforeReset=page.viewportSize();
  await page.setViewportSize({width:390,height:844});
  await details.getByRole("button", { name: "Reset kata sandi" }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await details.getByRole("button",{name:"Batal",exact:true}).click();
  await expect(details.getByRole("button",{name:"Reset kata sandi"})).toBeEnabled();
  await details.getByRole("button",{name:"Reset kata sandi"}).click();
  await details.getByRole("button",{name:"Konfirmasi",exact:true}).click();
  await expect(details.getByRole("status")).toContainText("masuk antrean");
  await expect(details.getByRole("region",{name:"Kata sandi sementara"})).toHaveCount(0);
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await expect(details.getByText("Pengiriman email kata sandi: Menunggu pengiriman",{exact:true})).toBeVisible();
  if(viewportBeforeReset)await page.setViewportSize(viewportBeforeReset);
  expect((await cp.request.get("/api/customer/portal")).status()).toBe(200);
  const resetToken = await customerPasswordToken(email, 'reset');
  await cp.goto("/login/pengaturan-kata-sandi?tujuan=reset#" + resetToken);
  await cp.getByLabel("Kata sandi baru",{exact:true}).fill(pass + "-reset");
  await cp.getByLabel("Ulangi kata sandi",{exact:true}).fill(pass + "-reset");
  await cp.getByRole("button",{name:"Simpan kata sandi",exact:true}).click();
  await expect(cp).toHaveURL(/\/login\?password=changed$/);
  expect((await cp.request.get("/api/customer/portal")).status()).toBe(401);
  await cp.goto("/");
  await expect(cp.getByRole("link", { name: "Masuk", exact: true })).toBeVisible();
  await cp.goto("/login");
  await expect(cp.getByRole("heading", { name: "Masuk ke akun" })).toBeVisible();
  await details.getByRole("button", { name: "Tangguhkan akun" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Konfirmasi", exact: true })
    .click();
  await expect(section.locator(".cash-admin-data").first()).toContainText("Ditangguhkan");
  expect((await portal.request.get("/api/public/" + slug)).status()).toBe(404);
  await details.getByRole("button", { name: "Pulihkan akun" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Konfirmasi", exact: true })
    .click();
  await expect(section.locator(".cash-admin-data").first()).toContainText("Aktif");
  await expect
    .poll(async () =>
      (await portal.request.get("/api/public/" + slug)).status(),
    )
    .toBe(200);
  await details.getByRole("button", { name: "Tutup", exact: true }).click();
  await dashboardLink(page, "Pengaturan");
  await page.getByLabel("Buka menu akun", { exact: true }).click();
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/login\?area=admin$/);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Masuk", exact: true })).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login\?area=admin$/);
  await customer.close();
  await portal.close();
});
test("permukaan HTTP, CSRF, namespace, cookie dan penolakan lintas role", async ({
  page,
  request,
}) => {
  for (const path of [
    "/api/admin/overview",
    "/api/customer/portal",
    "/api/customer/export",
  ])
    expect((await request.get(path)).status()).toBe(401);
  for (const path of [
    "/api/auth/register",
    "/kas-uji",
    "/member/kas%2Fkosong",
    "/api/public/admin",
  ])
    expect((await request.get(path)).status()).toBe(404);
  const admin = await syntheticAdmin(),
    body = { email: admin.email, password: admin.password, area: "admin" };
  expect((await request.post("/api/auth/login", { data: body })).status()).toBe(
    403,
  );
  const csrf = await (await request.get("/api/auth/csrf")).json();
  expect(
    (
      await request.post("/api/auth/login", {
        headers: {
          Origin: "https://example.invalid",
          "X-CSRF-Token": csrf.token,
        },
        data: body,
      })
    ).status(),
  ).toBe(403);
  const headers = {
    Origin: process.env.APP_ORIGIN!,
    "X-CSRF-Token": csrf.token,
  };
  const res = await request.post("/api/auth/login", { headers, data: body });
  expect(res.status()).toBe(200);
  const cookie = res.headers()["set-cookie"];
  for (const flag of [
    "__Host-",
    "Secure",
    "HttpOnly",
    "SameSite=strict",
    "Path=/",
  ])
    expect(cookie.toLowerCase()).toContain(flag.toLowerCase());
  expect(cookie.toLowerCase()).not.toContain("domain=");
  expect((await request.get("/api/customer/export")).status()).toBe(401);
  expect(
    (
      await request.post("/api/customer/portal", {
        headers,
        data: {
          action: "SAVE",
          name: "Uji",
          slug: "kas-uji",
          tenantId: "forged",
        },
      })
    ).status(),
  ).toBe(400);
  const login = await page.goto("/login");
  const staticPath = await page
    .locator('script[src^="/_next/static/"]')
    .first()
    .getAttribute("src");
  expect(staticPath).toBeTruthy();
  for (const path of [staticPath!, "/member/kas%2Fkosong"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(path === staticPath ? 200 : 404);
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response.headers()["referrer-policy"]).toBe("no-referrer");
  }
  expect(login?.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(login?.headers()["content-security-policy"]).not.toContain(
    "unsafe-eval",
  );
});

test("CSRF mismatch ditandai hanya untuk origin sah, logout sesi invalid menghapus cookie", async ({ page }) => {
  const origin = process.env.APP_ORIGIN!;
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const invalid = await page.request.post("/api/auth/logout", { data: {}, headers: { Origin: origin, "X-CSRF-Token": "a".repeat(64) } });
  expect(invalid.status()).toBe(403);
  expect(invalid.headers()["x-cash-csrf"]).toBe("retry");
  const crossOrigin = await page.request.post("/api/auth/logout", { data: {}, headers: { Origin: "https://example.invalid", "X-CSRF-Token": csrf.token } });
  expect(crossOrigin.status()).toBe(403);
  expect(crossOrigin.headers()["x-cash-csrf"]).toBeUndefined();
  const logout = await page.request.post("/api/auth/logout", { data: {}, headers: { Origin: origin, "X-CSRF-Token": csrf.token } });
  expect(logout.status()).toBe(200);
  const cookies = await page.context().cookies();
  expect(cookies.some(cookie => cookie.name === sessionCookies.customer)).toBe(false);
  expect(cookies.some(cookie => cookie.name === "__Host-cash-csrf")).toBe(true);
});

test("cookie sesi palsu, kedaluwarsa absolut dan idle tetap ditolak pada halaman publik", async ({ page }) => {
  const admin = await syntheticAdmin();
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Masuk", exact: true })).toBeVisible();
  const context = page.context();
  const origin = process.env.APP_ORIGIN!;
  await context.addCookies([{
    name: sessionCookies.admin,
    value: "a".repeat(64),
    domain: new URL(origin).hostname,
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
  }]);
  expect((await context.cookies(origin)).some((cookie) => cookie.name === sessionCookies.admin && cookie.secure)).toBe(true);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Masuk ke akun" })).toBeVisible();
  const pool = operator();
  try {
    for (const column of ["expires_at", "last_seen"] as const) {
      await page.goto("/login?area=admin");
      await page.getByLabel("Email", { exact: true }).fill(admin.email);
      await page.getByLabel("Kata sandi", { exact: true }).fill(admin.password);
      await page.getByRole("button", { name: "Masuk", exact: true }).click();
      await expect(page).toHaveURL(/\/admin$/);
      const cookie = (await context.cookies()).find((c) => c.name === sessionCookies.admin);
      expect(cookie).toBeDefined();
      const query = column === "expires_at"
        ? "UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE token_hash=$1"
        : "UPDATE sessions SET last_seen=clock_timestamp()-interval '31 minutes' WHERE token_hash=$1";
      expect((await pool.query(query, [digest(cookie!.value)])).rowCount).toBe(1);
      await page.goto("/");
      await expect(page.getByRole("link", { name: "Masuk", exact: true })).toBeVisible();
      await page.goto("/login");
      await expect(page.getByRole("heading", { name: "Masuk ke akun" })).toBeVisible();
      await page.goto("/admin");
      await expect(page).toHaveURL(/\/login\?area=admin$/);
    }
  } finally {
    await pool.end();
  }
});

test("admin mengganti kata sandi melalui menu akun",async({page})=>{
  const admin=await syntheticAdmin(), next=randomBytes(25).toString("hex");
  await page.goto("/login?area=admin");
  await page.getByLabel("Email",{exact:true}).fill(admin.email);
  await page.getByLabel("Kata sandi",{exact:true}).fill(admin.password);
  await page.getByRole("button",{name:"Masuk",exact:true}).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByLabel("Buka menu akun").click();
  await page.getByRole("link",{name:"Ganti kata sandi",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Ganti kata sandi"})).toBeVisible();
  const passwordCard=page.locator('.mumix-shared-dashboard .mumix-auth-card');
  await expect(page.getByLabel('Buka menu akun')).toBeVisible();
  await expect(passwordCard.getByRole('button',{name:'Simpan kata sandi',exact:true})).toBeVisible();
  await expect(passwordCard.getByRole('button',{name:'Keluar',exact:true})).toHaveCount(0);
  await expect(passwordCard.getByRole('link',{name:'Batal',exact:true})).toBeVisible();
  await passwordCard.getByRole("link",{name:"Batal",exact:true}).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/change-password");
  await page.getByLabel("Kata sandi saat ini", { exact: true }).fill(admin.password);
  await page.getByLabel("Kata sandi baru", { exact: true }).fill(next);
  await page.getByLabel("Ulangi kata sandi", { exact: true }).fill(next);
  await page.getByRole("button",{name:"Simpan kata sandi"}).click();
  await expect(page).toHaveURL(/\/admin$/);
});


test("password reveal remains stable after real logout", async ({page}) => {
  const admin=await syntheticAdmin();
  await page.setViewportSize({width:390,height:844});
  await page.goto("/login?area=admin");
  await page.getByLabel("Email",{exact:true}).fill(admin.email);
  await page.getByLabel("Kata sandi",{exact:true}).fill(admin.password);
  await page.getByRole("button",{name:"Masuk",exact:true}).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByLabel("Buka menu akun",{exact:true}).click();
  await page.getByRole("button",{name:"Keluar",exact:true}).click();
  await expect(page).toHaveURL(/\/login\?area=admin$/);
  const field=page.getByLabel("Kata sandi",{exact:true});
  await expect(field).toHaveAttribute("type","password");
  await field.fill("fixture-password-123!");
  const before=await field.boundingBox();
  await page.getByRole("button",{name:"Tampilkan kata sandi",exact:true}).click();
  await expect(field).toHaveAttribute("type","text");
  await expect(field).toHaveValue("fixture-password-123!");
  expect(await field.boundingBox()).toEqual(before);
  await page.getByRole("button",{name:"Sembunyikan kata sandi",exact:true}).click();
  await expect(field).toHaveAttribute("type","password");
  expect(await field.boundingBox()).toEqual(before);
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

test("sesi admin dan pelanggan dapat dipakai dan diakhiri secara independen", async ({ page }) => {
  const admin = await syntheticAdmin();
  const email = label() + "@example.invalid";
  const password = randomBytes(24).toString("hex");
  const origin = process.env.APP_ORIGIN!;
  const post = async (path: string, data: object) => {
    const { token } = await (await page.request.get("/api/auth/csrf")).json();
    return page.request.post(path, { data, headers: { Origin: origin, "X-CSRF-Token": token } });
  };
  expect((await post("/api/auth/login", { ...admin, area: "admin" })).status()).toBe(200);
  const created = await post("/api/admin/customers", { email });
  expect(created.ok()).toBe(true);
  const setup = await customerPasswordToken(email, "setup");
  expect((await post("/api/auth/password-email/change", { token: setup, password, confirmation: password })).status()).toBe(200);
  expect((await post("/api/auth/login", { email, password })).status()).toBe(200);
  const sessions = await page.context().cookies();
  for (const name of Object.values(sessionCookies)) {
    expect(sessions.find(cookie => cookie.name === name)).toMatchObject({ secure: true, httpOnly: true, path: "/" });
  }
  expect((await page.request.get("/api/admin/overview")).status()).toBe(200);
  const previous = sessions.find(cookie => cookie.name === sessionCookies.customer)!;
  expect((await post("/api/auth/rotate", { area: "customer" })).status()).toBe(200);
  const rotated = (await page.context().cookies()).find(cookie => cookie.name === sessionCookies.customer)!;
  expect(rotated.value).not.toBe(previous.value);
  expect(Math.abs(rotated.expires-previous.expires)).toBeLessThanOrEqual(2);
  expect(rotated.expires).toBeGreaterThan(Date.now()/1000);
  await page.context().addCookies([previous]);
  expect((await page.request.get("/api/customer/portal")).status()).toBe(401);
  await page.context().addCookies([rotated]);
  expect((await page.request.get("/api/customer/portal")).status()).toBe(200);
  expect((await page.request.get("/api/admin/overview")).status()).toBe(200);
  expect((await post("/api/auth/logout", { area: "customer" })).status()).toBe(200);
  expect((await page.request.get("/api/customer/portal")).status()).toBe(401);
  expect((await page.request.get("/api/admin/overview")).status()).toBe(200);
  expect((await post("/api/auth/login", { email, password })).status()).toBe(200);
  const replacement = randomBytes(24).toString("hex");
  const changed = await post("/api/auth/customer-password", { current: password, password: replacement, confirmation: replacement });
  expect(changed.status()).toBe(200);
  expect((await page.request.get("/api/customer/portal")).status()).toBe(401);
  expect((await page.request.get("/api/admin/overview")).status()).toBe(200);
  expect((await post("/api/auth/login", { email, password })).status()).toBe(401);
  expect((await post("/api/auth/login", { email, password: replacement })).status()).toBe(200);
  expect((await post("/api/auth/logout", { area: "admin" })).status()).toBe(200);
  expect((await page.request.get("/api/admin/overview")).status()).toBe(401);
  expect((await page.request.get("/api/customer/portal")).status()).toBe(200);
});
