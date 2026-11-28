import { test, expect } from "@playwright/test";
import { openCustomer } from "./customer";
test("bendahara mencatat kas, melakukan reversal dan menagih dua bulan tanpa pembayaran", async ({
  page,
  request,
}) => {
  await openCustomer(request, page.request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Cashflow", exact: true }).click();
  await page.locator("summary", { hasText: "Catat saldo awal" }).click();
  await page.getByLabel("Nominal (rupiah)").fill("10000");
  await page.getByLabel("Keterangan").fill("Pembukaan kas");
  await page.getByRole("button", { name: "Catat saldo awal" }).click();
  await expect(
    page.getByRole("heading", { name: "Pembukaan kas" }),
  ).toBeVisible();
  await page.locator("summary", { hasText: "Balikkan transaksi" }).click();
  await page.getByLabel("Alasan koreksi").fill("Koreksi pembukaan");
  await page.getByRole("button", { name: "Balikkan transaksi" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Konfirmasi", exact: true })
    .click();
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
  await page.getByRole("link", { name: "Iuran", exact: true }).click();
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
