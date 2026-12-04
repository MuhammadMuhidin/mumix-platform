import { dashboardLink } from "./dashboard-navigation";
import { test, expect } from "@playwright/test";
import { openCustomer, post } from "./customer";
test("bendahara mencatat kas, melakukan reversal dan menagih dua bulan tanpa pembayaran", async ({
  page,
  request,
}) => {
  await openCustomer(request, page.request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await dashboardLink(page, "Cashflow");
  await page.getByRole("button", { name: "Catat saldo awal", exact:true }).click();
  await page.getByLabel("Nominal (rupiah)").fill("10000");
  await page.getByLabel("Keterangan").fill("Pembukaan kas");
  await page.getByRole("dialog",{name:"Catat saldo awal",exact:true}).getByRole("button", { name: "Catat saldo awal",exact:true }).click();
  await expect(page.getByRole("dialog",{name:"Catat saldo awal"}).getByRole("status")).toContainText("berhasil");
  await page.getByRole("dialog",{name:"Catat saldo awal"}).getByRole("button",{name:"Tutup"}).click();
  await expect(
    page.getByRole("heading", { name: "Pembukaan kas" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Balikkan transaksi", exact:true }).click();
  await page.getByLabel("Alasan koreksi").fill("Koreksi pembukaan");
  await page.getByRole("dialog",{name:"Balikkan transaksi",exact:true}).getByRole("button", { name: "Balikkan transaksi",exact:true }).click();
  await page
    .getByRole("dialog",{name:/^Konfirmasi/})
    .getByRole("button", { name: "Konfirmasi", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Koreksi pembukaan" }),
  ).toBeVisible();
  await dashboardLink(page, "Anggota");
  await page.getByRole("button", { name: "Tambah anggota", exact:true }).click();
  await page.getByLabel("Kode anggota").fill("A01");
  await page.getByLabel("Nama", { exact: true }).fill("Anggota sintetis");
  await page.getByLabel("Tanggal bergabung").fill("2024-01-01");
  await page.getByRole("dialog",{name:"Tambah anggota",exact:true}).getByRole("button", { name: "Tambah anggota",exact:true }).click();
  await expect(page.getByRole("dialog",{name:"Tambah anggota"}).getByRole("status")).toContainText("berhasil");
  await page.getByRole("dialog",{name:"Tambah anggota"}).getByRole("button",{name:"Tutup"}).click();
  await expect(
    page.getByRole("heading", { name: "Anggota sintetis" }),
  ).toBeVisible();
  await dashboardLink(page, "Iuran");
  await page.getByRole("button", { name: "Tambah jenis iuran", exact:true }).click();
  await page.getByLabel("Nama", { exact: true }).fill("Kas bulanan");
  await page.getByLabel("Jatuh tempo pertama").fill("2024-01-31");
  await page.getByLabel("Nominal (rupiah)").fill("500");
  await page.getByRole("dialog",{name:"Tambah jenis iuran",exact:true}).getByRole("button", { name: "Tambah jenis iuran",exact:true }).click();
  await expect(page.getByRole("dialog",{name:"Tambah jenis iuran"}).getByRole("status")).toContainText("berhasil");
  await page.getByRole("dialog",{name:"Tambah jenis iuran"}).getByRole("button",{name:"Tutup"}).click();
  await page.getByRole("button", { name: "Buat tagihan periode", exact:true }).click();
  await page.getByLabel("Dari bulan").fill("2024-01");
  await page.getByLabel("Sampai bulan", { exact: false }).fill("2024-02");
  await page.getByRole("dialog",{name:"Buat tagihan periode",exact:true}).getByRole("button", { name: "Buat tagihan periode",exact:true }).click();
  await expect(page.getByText("2 tagihan baru dibuat.")).toBeVisible();
  await page.getByRole("dialog",{name:"Buat tagihan periode"}).getByRole("button",{name:"Tutup"}).click();
  await dashboardLink(page, "Tagihan dan tunggakan");
  await expect(page.locator("article")).toHaveCount(2);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await dashboardLink(page, "Ringkasan");
  await expect(
    page.locator(".cash-customer-balance>strong"),
  ).toContainText("0");
  await expect(
    page.locator(".cash-customer-kpis a").filter({ hasText: "Tunggakan" }).locator("strong"),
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
    await article.getByRole("button", { name: "Catat pemasukan", exact: true }).click();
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
  const search = page.getByRole("searchbox", { name: "Cari" });
  await search.fill("Retry sintetis");
  await page.getByRole("button", { name: "Terapkan" }).click();
  await expect(search).toHaveAttribute("value", "Retry sintetis");
  await expect(page.getByRole("heading", { name: "Retry sintetis" })).toBeVisible();
  await expect(page).not.toHaveURL(/Retry|[?&]q=/);
  await search.fill("Pencarian berbeda");
  await page.getByRole("button", { name: "Terapkan" }).click();
  await expect(page.getByText("Belum ada data",{exact:true})).toBeVisible();
  await expect(page).not.toHaveURL(/Pencarian|[?&]q=/);
});
