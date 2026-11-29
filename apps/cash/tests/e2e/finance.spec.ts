import { test, expect } from "@playwright/test";
import { openCustomer, post } from "./customer";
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

test("retry DIRECT setelah respons hilang dan reload tidak menggandakan ledger; pencarian tidak masuk URL", async ({ page, request }) => {
  await openCustomer(request, page.request);
  const category = await post(page.request, "/api/customer/finance", { action: "CATEGORY", key: crypto.randomUUID(), name: "Retry kategori", direction: "INCOME" });
  await page.goto("/dashboard/categories");
  const article = page.locator("article").filter({ has: page.getByRole("heading", { name: "Retry kategori" }) });
  const fill = async () => {
    await article.getByText("Catat pemasukan", { exact: true }).click();
    await article.getByLabel("Nominal (rupiah)").fill("500000");
    await article.getByLabel("Tanggal efektif").fill("2020-01-01");
    await article.getByLabel("Keterangan").fill("Retry sintetis");
  };
  await fill();
  await page.route("**/api/customer/finance", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const upstream = await route.fetch();
    expect(upstream.status()).toBe(200);
    await route.abort();
  });
  await article.getByRole("button", { name: "Simpan transaksi" }).click();
  await expect(article.getByRole("alert")).toBeVisible();
  await page.unroute("**/api/customer/finance");
  await page.reload();
  await fill();
  await article.getByRole("button", { name: "Simpan transaksi" }).click();
  await expect(article.getByText("Perubahan tersimpan.")).toBeVisible();
  const ledger = await (await page.request.get("/api/customer/finance?view=ledger")).json();
  expect(ledger.rows.filter((row: { label: string }) => row.label === "Retry sintetis")).toHaveLength(1);
  expect(category.id).toBeTruthy();
  await page.goto("/dashboard/ledger");
  await page.getByRole("textbox", { name: "Cari" }).fill("Retry sintetis");
  await page.getByRole("button", { name: "Terapkan" }).click();
  await expect(page.getByRole("heading", { name: "Retry sintetis" })).toBeVisible();
  await expect(page).not.toHaveURL(/Retry|[?&]q=/);
  await page.getByRole("textbox", { name: "Cari" }).fill("Pencarian berbeda");
  await page.getByRole("button", { name: "Terapkan" }).click();
  await expect(page.getByText("Belum ada data yang sesuai dengan filter ini.")).toBeVisible();
  await expect(page).not.toHaveURL(/Pencarian|[?&]q=/);
});
