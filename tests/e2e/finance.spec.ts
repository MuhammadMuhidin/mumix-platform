import { test, expect, type APIRequestContext } from "@playwright/test";
import { label, syntheticAdmin, uid } from "../synthetic";

async function post(
  client: APIRequestContext,
  path: string,
  data: Record<string, unknown>,
) {
  const { token } = await (await client.get("/api/auth/csrf")).json();
  const response = await client.post(path, {
    data,
    headers: { Origin: process.env.APP_ORIGIN!, "X-CSRF-Token": token },
  });
  expect(response.status()).toBe(200);
  return response.json();
}
test("bendahara mencatat kas, melakukan reversal dan menagih dua bulan tanpa pembayaran", async ({
  page,
  request,
}) => {
  const admin = await syntheticAdmin();
  await post(request, "/api/auth/login", {
    email: admin.email,
    password: admin.password,
  });
  const plan = await post(request, "/api/admin/plans", {
    name: label(),
    days: 7,
    price: "0",
    available: true,
  });
  const customer = await post(request, "/api/admin/customers", {
    email: label() + "@example.invalid",
  });
  await post(request, "/api/admin/subscriptions", {
    action: "ACTIVATE",
    customerId: customer.id,
    planId: plan.id,
  });
  expect(
    (await request.get("/api/customer/finance?view=ledger")).status(),
  ).toBe(403);
  await post(page.request, "/api/auth/redeem", {
    credential: customer.credential,
    password: uid(),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Transaksi kas", exact: true }).click();
  await page.locator("summary", { hasText: "Catat saldo awal" }).click();
  await page.getByLabel("Nominal (rupiah)").fill("10000");
  await page.getByLabel("Keterangan").fill("Pembukaan kas");
  await page.getByRole("button", { name: "Catat saldo awal" }).click();
  await expect(
    page.getByRole("heading", { name: "Pembukaan kas" }),
  ).toBeVisible();
  await page.locator("summary", { hasText: "Balikkan transaksi" }).click();
  await page.getByLabel("Alasan koreksi").fill("Koreksi pembukaan");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Balikkan transaksi" }).click();
  await expect(
    page.getByRole("heading", { name: "Koreksi pembukaan" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Anggota", exact: true }).click();
  await page.locator("summary", { hasText: "Tambah anggota" }).click();
  await page.getByLabel("Kode anggota").fill("A01");
  await page.getByLabel("Nama", { exact: true }).fill("Anggota sintetis");
  await page.getByLabel("Tanggal bergabung").fill("2024-01-01");
  await page.getByRole("button", { name: "Tambah anggota" }).click();
  await expect(
    page.getByRole("heading", { name: "Anggota sintetis" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Jenis iuran", exact: true }).click();
  await page.locator("summary", { hasText: "Tambah jenis iuran" }).click();
  await page.getByLabel("Nama", { exact: true }).fill("Kas bulanan");
  await page.getByLabel("Jatuh tempo pertama").fill("2024-01-31");
  await page.getByLabel("Nominal (rupiah)").fill("500");
  await page.getByRole("button", { name: "Tambah jenis iuran" }).click();
  await page.locator("summary", { hasText: "Buat tagihan periode" }).click();
  await page.getByLabel("Dari bulan").fill("2024-01");
  await page.getByLabel("Sampai bulan", { exact: false }).fill("2024-02");
  await page.getByRole("button", { name: "Buat tagihan periode" }).click();
  await expect(page.getByText("2 tagihan baru dibuat.")).toBeVisible();
  await page
    .getByRole("link", { name: "Tagihan dan tunggakan", exact: true })
    .click();
  await expect(page.locator("article")).toHaveCount(2);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("link", { name: "Ringkasan", exact: true }).click();
  await expect(
    page.locator("dt").filter({ hasText: "Saldo kas" }).locator("+ dd"),
  ).toContainText("0");
  await expect(
    page.locator("dt").filter({ hasText: "Tunggakan" }).locator("+ dd"),
  ).toContainText("1.000");
  await page.screenshot({
    path: test.info().outputPath("ringkasan-mobile.png"),
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({
    path: test.info().outputPath("ringkasan-desktop.png"),
  });
});
