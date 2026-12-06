import { test, expect } from "@playwright/test";
import sharp from "sharp";
import { label, uid } from "../synthetic";
import { openCustomer, post } from "./customer";

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`anggota mengirim bukti tanpa kode unggah dan memperoleh kuitansi (${viewport.width})`, async ({ page, request, browser }) => {
    await openCustomer(request, page.request);
    const send = (data: Record<string, unknown>) =>
      post(page.request, "/api/customer/finance", { key: uid(), ...data });
    const { today } = await (await page.request.get("/api/customer/summary")).json();
    const slug = "kas-mandiri-" + label();
    await send({ action: "MEMBER", name: "Anggota Mandiri", code: "MANDIRI-UJI", joinedOn: today });
    const contribution = await send({ action: "CONTRIBUTION", name: "Iuran", recurrence: "MONTHLY", firstDue: today, amount: "50000" });
    await send({ action: "GENERATE", id: contribution.id, period: today.slice(0, 7) });
    const profile = await post(page.request, "/api/customer/portal", { action: "SAVE", name: "Kas Mandiri", slug });
    await post(page.request, "/api/customer/portal", { action: "PUBLISH", profileId: profile.id });
    const visitor = await browser.newPage({ baseURL: process.env.APP_ORIGIN, viewport });
    try {
      // The loading shell can stream before Next renders the not-found boundary.
      for (const path of ["anggota", "bukti"]) {
        await visitor.goto("/member/" + slug + "/" + path);
        await expect(visitor.getByRole("heading", { name: "Halaman tidak tersedia", exact: true })).toBeVisible();
        await expect(visitor.getByLabel("Kode anggota", { exact: true })).toHaveCount(0);
        await expect(visitor.getByText("Anggota Mandiri", { exact: true })).toHaveCount(0);
      }
      await page.goto("/dashboard/transparency");
      for (const flag of ["allow_proofs", "show_member_details"])
        await page.locator('input[name="' + flag + '"]').check();
      await page.getByRole("button", { name: "Simpan visibilitas" }).click();
      await expect(page.getByText("Visibilitas tersimpan.")).toBeVisible();

      await visitor.goto("/member/" + slug + "/bukti");
      await expect(visitor.getByLabel("Kode anggota", { exact: true })).toBeVisible();
      await expect(visitor.getByLabel("Kode unggah")).toHaveCount(0);
      await visitor.goto("/member/" + slug + "/anggota");
      await visitor.getByRole("button", { name: "Tampilkan", exact: true }).click();
      await expect(visitor.locator(".cash-public-card").getByText("Anggota Mandiri", {exact:true})).toBeVisible();
      await expect(visitor.locator(".cash-public-card")).toContainText("MANDIRI-UJI");
      expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await visitor.screenshot({path:test.info().outputPath("anggota-publik-"+viewport.width+".png")});
      await visitor.getByRole("button", { name: "Kirim bukti", exact: true }).click();
      await expect(visitor.getByLabel("Kode anggota", { exact: true })).toHaveValue("MANDIRI-UJI");
      await visitor.getByRole("button", { name: "Cari tagihan", exact: true }).click();
      await visitor.getByLabel("Foto bukti transfer").setInputFiles({
        name: "bukti.png", mimeType: "image/png",
        buffer: await sharp({ create: { width: 8, height: 8, channels: 3, background: "white" } }).png().toBuffer(),
      });
      expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await visitor.getByRole("button", { name: "Kirim bukti", exact: true }).click();
      await expect(visitor.locator("output")).toContainText("Menunggu verifikasi");
      expect((await (await page.request.get("/api/customer/summary")).json()).balance).toBe("0");
      const [proof] = (await (await page.request.get("/api/customer/finance?view=proofs")).json()).rows;
      await send({ action: "APPROVE_PROOF", id: proof.id, date: today });
      expect((await (await page.request.get("/api/customer/summary")).json()).balance).toBe("50000");

      await visitor.goto("/member/" + slug + "/anggota");
      await visitor.getByRole("button", { name: "Tampilkan", exact: true }).click();
      const receipt = visitor.getByRole("link", { name: "Unduh kuitansi PDF" });
      await expect(receipt).toBeVisible();
      const href = (await receipt.getAttribute("href"))!;
      const response = await visitor.request.get(href);
      expect(response.status()).toBe(200);
      expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
      await page.goto("/dashboard/transparency");
      await page.locator('input[name="show_member_details"]').uncheck();
      await page.locator('input[name="allow_proofs"]').uncheck();
      await page.getByRole("button", { name: "Simpan visibilitas" }).click();
      await expect(page.getByText("Visibilitas tersimpan.")).toBeVisible();
      expect((await visitor.request.get(href)).status()).toBe(404);
      await visitor.goto("/member/" + slug + "/bukti");
      await expect(visitor.getByRole("heading", { name: "Halaman tidak tersedia", exact: true })).toBeVisible();
      await expect(visitor.getByLabel("Kode anggota", { exact: true })).toHaveCount(0);
    } finally {
      await visitor.close();
    }
  });
}
