import { dashboardLink } from "./dashboard-navigation";
import { test, expect } from "@playwright/test";
import sharp from "sharp";
import { label, uid } from "../synthetic";
import { openCustomer, post } from "./customer";

test("bendahara menerbitkan tagihan pengganti dengan tarif yang dikonfirmasi", async ({ page, request }) => {
  await openCustomer(request, page.request);
  const send = (data: Record<string, unknown>) =>
    post(page.request, "/api/customer/finance", { key: uid(), ...data });
  await send({ action: "MEMBER", name: "Anggota uji", code: "P01", joinedOn: "2020-01-01" });
  const contribution = await send({
    action: "CONTRIBUTION", name: "Iuran", recurrence: "MONTHLY", firstDue: "2020-01-10", amount: "500",
  });
  await send({ action: "GENERATE", id: contribution.id, period: "2099-02" });
  const [invoice] = (await (await page.request.get("/api/customer/finance?view=invoices")).json()).rows;
  await send({ action: "VOID_INVOICE", id: invoice.id });
  await send({ action: "RATE", id: contribution.id, validFrom: "2099-02-01", amount: "700" });

  await page.goto("/dashboard/invoices");
  const original = page.locator("article").filter({ hasText: "Dibatalkan" });
  await original.getByRole("button", { name: /Terbitkan ulang tagihan/ }).click();
  await page.getByRole("dialog",{name:"Terbitkan ulang tagihan",exact:true}).getByRole("button",{name:"Terbitkan ulang tagihan",exact:true}).click();
  const confirmation = page.getByRole("dialog",{name:/^Konfirmasi/});
  await expect(confirmation).toContainText("700");
  await confirmation.getByRole("button", { name: "Konfirmasi", exact: true }).click();
  await expect(original).toContainText("500");
  await expect(page.locator("article").filter({ hasText: "Belum jatuh tempo" })).toContainText("700");
  await expect(original.getByRole("button",{name:"Terbitkan ulang tagihan"})).toHaveCount(0);
});

test("bendahara melunasi beberapa periode, membalik pembayaran dan memverifikasi bukti pengunjung", async ({
  page,
  request,
  browser,
}) => {
  await openCustomer(request, page.request);
  const send = (data: Record<string, unknown>) =>
    post(page.request, "/api/customer/finance", { key: uid(), ...data });
  const slug = "kas-" + label();
  const profile = await post(page.request, "/api/customer/portal", {
    action: "SAVE",
    name: "Kas uji",
    slug,
  });
  await post(page.request, "/api/customer/portal", {
    action: "PUBLISH",
    profileId: profile.id,
  });
  await send({
    action: "MEMBER",
    name: "Anggota uji",
    code: "P01",
    joinedOn: "2020-01-01",
  });
  const contribution = await send({
    action: "CONTRIBUTION",
    name: "Iuran",
    recurrence: "MONTHLY",
    firstDue: "2020-01-01",
    amount: "500",
  });
  await send({
    action: "GENERATE",
    id: contribution.id,
    period: "2099-01",
    through: "2099-02",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/invoices");
  await expect(page.locator(".cash-invoice-card")).toHaveCount(2);
  await page.getByRole("link",{name:"Belum lunas 2",exact:true}).click();
  await expect(page.getByRole("link",{name:"Belum lunas 2",exact:true})).toHaveAttribute("aria-current","page");
  await expect(page.locator(".cash-invoice-card")).toHaveCount(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:test.info().outputPath("tagihan-mobile.png")});
  await page.getByRole("link",{name:"Semua 2",exact:true}).click();
  await expect(page.getByRole("link",{name:"Semua 2",exact:true})).toHaveAttribute("aria-current","page");
  await page.locator("article").first().getByRole("button", { name: "Catat pembayaran", exact:true }).click();
  for (const checkbox of await page.getByRole("checkbox").all())
    await checkbox.check();
  await page.getByLabel("Tanggal dana diterima").fill("2020-01-12");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: test.info().outputPath("pembayaran-mobile.png"),
  });
  await page.getByRole("dialog",{name:/^Catat pembayaran/}).getByRole("button", { name: /Catat pembayaran/ }).click();
  await page
    .getByRole("dialog",{name:/^Konfirmasi/})
    .getByRole("button", { name: "Konfirmasi", exact: true })
    .click();
  await expect(
    page.locator("article").filter({ hasText: "Lunas" }),
  ).toHaveCount(2);
  await dashboardLink(page, "Pembayaran");
  await expect(
    page.getByRole("heading", { level: 1, name: "Pembayaran", exact: true }),
  ).toBeVisible();
  await expect(page.locator("article")).toContainText("1.000");
  await expect(page.locator("article")).toContainText("2020-01-12");
  await expect(page.getByText("Rekonsiliasi · 0 selisih")).toBeVisible();
  await page.getByRole("button", { name: /Balikkan pembayaran/ }).click();
  await page.getByLabel("Alasan koreksi").fill("Pengembalian dana");
  await page.getByRole("dialog",{name:"Balikkan pembayaran",exact:true}).getByRole("button", { name: "Balikkan pembayaran",exact:true }).click();
  await page
    .getByRole("dialog",{name:/^Konfirmasi/})
    .getByRole("button", { name: "Konfirmasi", exact: true })
    .click();
  await expect(page.locator("article")).toContainText("Sudah dibalik");
  await dashboardLink(page, "Iuran");
  await dashboardLink(page, "Tagihan dan tunggakan");
  await expect(page.getByText("Terbitkan kode unggah")).toHaveCount(0);
  await page.goto("/dashboard/transparency");
  await page.locator('input[name="allow_proofs"]').check();
  await page.getByRole("button", { name: "Simpan visibilitas" }).click();
  await expect(page.getByText("Visibilitas tersimpan.")).toBeVisible();
  const visitor = await browser.newPage({
    baseURL: process.env.APP_ORIGIN,
    viewport: { width: 390, height: 844 },
  });
  try {
    await visitor.goto("/member/" + slug + "/bukti");
    await visitor.getByLabel("Kode anggota").fill("P01");
    await visitor.getByLabel("Periode (opsional)").fill("2099-01");
    await visitor.getByRole("button", { name: "Cari tagihan" }).click();
    await visitor.getByLabel("Foto bukti transfer").setInputFiles({
      name: "bukti.png",
      mimeType: "image/png",
      buffer: await sharp({
        create: { width: 4, height: 4, channels: 3, background: "white" },
      })
        .png()
        .toBuffer(),
    });
    await visitor.getByRole("button", { name: "Kirim bukti" }).click();
    await expect(visitor.locator("output")).toContainText(
      "Menunggu verifikasi",
    );
  } finally {
    await visitor.close();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await dashboardLink(page, "Verifikasi");
  await expect(
    page.getByRole("heading", { level: 1, name: "Verifikasi bukti" }),
  ).toBeVisible();
  await expect(page.locator("article")).toContainText("Menunggu verifikasi");
  await page.getByRole("button", { name: /Setujui bukti/ }).click();
  await page.screenshot({
    path: test.info().outputPath("verifikasi-desktop.png"),
  });
  await page.getByRole("dialog",{name:"Setujui bukti",exact:true}).getByRole("button", { name: "Setujui bukti",exact:true }).click();
  await page
    .getByRole("dialog",{name:/^Konfirmasi/})
    .getByRole("button", { name: "Konfirmasi", exact: true })
    .click();
  await expect(page.locator("article")).toContainText("Disetujui");
  const summary = await (
    await page.request.get("/api/customer/summary")
  ).json();
  expect(summary.balance).toBe("500");
  await page.goto("/dashboard/invoices");
  await page.locator(".cash-invoice-card").filter({hasText:"Belum jatuh tempo"}).locator(".cash-invoice-more>summary").click();
  await page.getByRole("button", { name: /Batalkan tagihan/ }).click();
  await page.getByRole("dialog",{name:"Batalkan tagihan",exact:true}).getByRole("button", { name: "Batalkan tagihan",exact:true }).click();
  await page
    .getByRole("dialog",{name:/^Konfirmasi/})
    .getByRole("button", { name: "Konfirmasi", exact: true })
    .click();
  await expect(
    page.locator("article").filter({ hasText: "Dibatalkan" }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("button",{name:"Catat pembayaran",exact:true}),
  ).toHaveCount(0);
});
