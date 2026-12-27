import { sessionCookies } from "../../src/modules/auth/secrets";
import { dashboardLink } from "./dashboard-navigation";
import { test, expect, type Page } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import AxeBuilder from "@axe-core/playwright";
import { label, uid } from "../synthetic";
import { openCustomer, post, submitMemberProof } from "./customer";

const sizes = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
];

test("tab lama meminta muat ulang setelah visibilitas diubah", async ({ page, request }) => {
  await openCustomer(request, page.request);
  const slug = "kas-vis-" + label();
  const profile = await post(page.request, "/api/customer/portal", {
    action: "SAVE", name: "Kas uji visibilitas", slug,
  });
  await post(page.request, "/api/customer/portal", { action: "PUBLISH", profileId: profile.id });

  await page.goto("/dashboard/transparency");
  const balanceBox = page.getByRole("checkbox", { name: "Saldo kas", exact: true });
  const save = page.getByRole("button", { name: "Simpan visibilitas" });
  await balanceBox.check();
  await save.click();
  await expect(page.getByText("Visibilitas tersimpan.")).toBeVisible();
  const publicBalance = async () => (await (await request.get("/api/public/" + slug)).json()).data?.balance;
  expect(await publicBalance()).toBe("0");

  const stale = await page.context().newPage();
  try {
    await stale.goto("/dashboard/transparency");
    await expect(stale.getByRole("checkbox", { name: "Saldo kas", exact: true })).toBeChecked();
    await balanceBox.uncheck();
    await save.click();
    await expect(page.getByText("Visibilitas tersimpan.")).toBeVisible();
    await stale.getByRole("checkbox", { name: "Laporan publik", exact: true }).check();
    await stale.getByRole("button", { name: "Simpan visibilitas" }).click();
    await expect(stale.getByRole("alert").filter({ hasText: "Visibilitas sudah berubah" })).toBeVisible();
    expect(await publicBalance()).toBeUndefined();
    await stale.getByRole("button", { name: "Muat ulang pengaturan" }).click();
    const reloadedBalance = stale.getByRole("checkbox", { name: "Saldo kas", exact: true });
    await expect(reloadedBalance).toBeEnabled();
    await expect(reloadedBalance).not.toBeChecked();
    await stale.getByRole("checkbox", { name: "Laporan publik", exact: true }).check();
    await stale.getByRole("button", { name: "Simpan visibilitas" }).click();
    await expect(stale.getByText("Visibilitas tersimpan.")).toBeVisible();
    expect(await publicBalance()).toBeUndefined();
  } finally {
    await stale.close();
  }
});

async function capture(page: Page, name: string, heading?: string) {
  if (heading)
    await expect(
      page.getByRole("heading", { level: 1, name: heading, exact: true }),
    ).toBeVisible();
  const adminContent: Record<string, string> = {
    "admin-ringkasan": ".cash-admin-metrics",
    "admin-pelanggan": ".cash-admin-filter",
    "admin-paket": ".cash-admin-chips",
    "admin-langganan": ".cash-admin-filter",
    "admin-monitoring": ".cash-admin-filter",
  };
  if (adminContent[name]) await expect(page.locator(adminContent[name])).toBeVisible();
  expect(
    await page.evaluate(() => ({
      fits: document.documentElement.scrollWidth <= innerWidth,
      language: document.documentElement.lang,
    })),
  ).toEqual({ fits: true, language: "id" });
  if (
    [
      "landing",
      "login",
      "customer-ringkasan",
      "customer-pratinjau",
      "customer-konfirmasi",
      "customer-laporan",
      "portal-anggota",
      "portal-laporan",
      "portal-bukti",
      "admin-ringkasan",
    ].includes(name)
  ) {
    if (name === "landing") {
      // Scan actual text colors after the staggered card fade has finished.
      const cards = page.locator(".mumix-subscription-card");
      await expect(cards.first()).toBeVisible();
      for (const card of await cards.all()) {
        await card.scrollIntoViewIfNeeded();
        await expect(card).toHaveCSS("opacity", "1");
      }
    }
    const report = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      report.violations.map(({ id, nodes }) => ({
        id,
        targets: nodes.map((node) => node.target),
      })),
    ).toEqual([]);
  }
  await page.screenshot({
    path: test.info().outputPath(name + ".png"),
    fullPage: ![
      "customer-pratinjau",
      "customer-konfirmasi",
      "customer-menyimpan-identitas",
    ].includes(name),
    animations: "disabled",
  });
}

for (const size of sizes) {
  test(`Phase 4 · portal, laporan, navigasi dan aksesibilitas · ${size.name}`, async ({
    page,
    browser,
    request,
  }) => {
    const viewport = { width: size.width, height: size.height };
    await page.setViewportSize(viewport);
    const { customer, plan } = await openCustomer(request, page.request);
    const { today } = await (
      await page.request.get("/api/customer/summary")
    ).json();
    const send = (data: Record<string, unknown>) =>
      post(page.request, "/api/customer/finance", { key: uid(), ...data });
    const slug = "kas-ui-" + label();
    const name = "Kas Komunitas Uji";
    const entry = await send({
      action: "OPENING",
      date: today,
      amount: "200000",
      note: "=Info privat",
    });
    await send({
      action: "MEMBER",
      name: "Anggota Privat Uji",
      code: "PRIVAT-UJI",
      joinedOn: today,
    });
    const contribution = await send({
      action: "CONTRIBUTION",
      name: "Iuran bulanan",
      recurrence: "MONTHLY",
      firstDue: today,
      amount: "50000",
    });
    await send({
      action: "GENERATE",
      id: contribution.id,
      period: today.slice(0, 7),
    });
    const visitors = await browser.newContext({
      baseURL: process.env.APP_ORIGIN,
      viewport,
    });
    const visitor = await visitors.newPage();
    const errors: string[] = [];
    visitor.on("pageerror", (error) => errors.push(error.message));
    page.on("pageerror", (error) => errors.push(error.message));

    try {
      await visitor.goto("/");
      await visitor.keyboard.press("Tab");
      await expect(
        visitor.getByRole("link", { name: "Lewati ke konten" }),
      ).toBeFocused();
      const faq = visitor.locator("details", {
        hasText: "Bagaimana cara mendapatkan akun?",
      });
      await expect(faq).toHaveCSS("translate", "none");
      await faq.locator("summary").click();
      await expect(faq).toHaveJSProperty("open", true);
      await expect(
        visitor.getByText("Pilih paket yang tersedia", { exact: false }),
      ).toBeVisible();
      if (process.env.WHATSAPP_NUMBER) {
        const order = visitor
          .getByRole("link", { name: "Pilih paket" })
          .first();
        await expect(order).toHaveAttribute(
          "href",
          new RegExp(
            "^https://wa.me/" + process.env.WHATSAPP_NUMBER + "\\?text=",
          ),
        );
      }
      await capture(
        visitor,
        "landing",
        "Catat kas dengan rapi. Bagikan dengan jelas.",
      );
      await visitor.getByRole("link", { name: "Masuk", exact: true }).click();
      await capture(visitor, "login", "Masuk ke akun");
      await visitor
        .getByLabel("Email", { exact: true })
        .fill("uji-invalid-" + label() + "@example.invalid");
      await visitor.getByLabel("Kata sandi", { exact: true }).fill(uid());
      await visitor.getByRole("button", { name: "Masuk", exact: true }).click();
      await expect(
        visitor
          .getByRole("alert")
          .filter({ hasText: /masuk|sandi|kredensial/i }),
      ).toBeVisible();

      await page.goto("/dashboard");
      await expect(page.locator(".cash-overview .cash-customer-balance")).toBeVisible();
      const chart = page.locator(".cash-overview-chart");
      const recent = page.locator(".cash-overview-recent");
      await expect(chart).toBeVisible();
      await expect(recent).toBeVisible();
      const chartBounds = await chart.boundingBox();
      const recentBounds = await recent.boundingBox();
      expect(chartBounds).not.toBeNull();
      expect(recentBounds).not.toBeNull();
      if (size.name === "desktop") {
        expect(recentBounds!.x).toBeGreaterThan(chartBounds!.x);
      } else {
        expect(recentBounds!.y).toBeGreaterThan(chartBounds!.y);
      }
      await capture(page, "customer-ringkasan", "Kas saya");
      await dashboardLink(page, "Transparansi");
      await page.getByRole("button",{name:"Atur identitas kas"}).click();
      await page.getByLabel("Nama kas untuk publik").fill(name);
      await page.getByLabel("Slug portal").fill(slug);
      await expect(page.getByText("Tersedia saat diperiksa.")).toBeVisible();
      let continueSave!: () => void;
      const pendingSave = new Promise<void>((resolve) => {
        continueSave = resolve;
      });
      await page.route(
        "**/api/customer/portal",
        async (route) => {
          await pendingSave;
          await route.continue();
        },
        { times: 1 },
      );
      try {
        await page.getByRole("button", { name: "Simpan identitas" }).click();
        await expect(
          page.getByRole("button", { name: "Memproses…" }),
        ).toBeDisabled();
        await capture(page, "customer-menyimpan-identitas");
      } finally {
        continueSave();
      }
      const identity = page.getByRole("dialog",{name:/identitas kas/});
      await expect(identity.locator("output")).toHaveText("Identitas kas tersimpan.");
      await identity.getByRole("button",{name:"Tutup"}).click();
      await expect(
        page.getByRole("button", { name: "Publikasikan portal" }),
      ).toBeVisible();

      expect((await visitor.request.get("/api/public/" + slug)).status()).toBe(
        404,
      );
      await dashboardLink(page, "Cashflow");
      await page.locator("summary", { hasText: "Tampilkan di portal" }).click();
      await page
        .getByRole("button", { name: "Pilih transaksi", exact: true })
        .click();
      await expect(
        page.getByText("Dipilih untuk portal", { exact: true }),
      ).toBeVisible();
      await page.getByLabel("Cari", { exact: true }).fill("Tidak ditemukan");
      await page.getByRole("button", { name: "Terapkan", exact: true }).click();
      await expect(
        page.locator(".cash-customer-empty").getByText("Belum ada data",{exact:true}),
      ).toBeVisible();
      await page.goto("/dashboard/ledger");
      await capture(page, "customer-cashflow", "Arus Kas");

      await dashboardLink(page, "Transparansi");
      await expect(page.getByRole("checkbox")).toHaveCount(8);
      for (const checkbox of await page.locator('input[type="checkbox"]:not([name="show_member_details"])').all())
        await checkbox.check();
      await page
        .getByRole("button", { name: "Pratinjau pengunjung", exact: true })
        .click();
      const preview = page.getByRole("dialog");
      await expect(
        preview.getByText("200.000", { exact: false }).first(),
      ).toBeVisible();
      await expect(preview).not.toContainText("Info privat");
      await capture(page, "customer-pratinjau");
      await page.keyboard.press("Escape");
      await expect(
        page.getByRole("button", { name: "Pratinjau pengunjung", exact: true }),
      ).toBeFocused();
      await page.getByRole("button", { name: "Simpan visibilitas" }).click();
      await expect(page.getByText("Visibilitas tersimpan.")).toBeVisible();

      const publish = page.getByRole("button", { name: "Publikasikan portal" });
      await publish.click();
      await expect(
        page.getByRole("button", { name: "Batal", exact: true }),
      ).toBeFocused();
      await capture(page, "customer-konfirmasi");
      await page.keyboard.press("Escape");
      await expect(publish).toBeFocused();
      await publish.click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Konfirmasi", exact: true })
        .click();
      await expect(page.getByText("Alamat /member/" + slug + " telah dikunci.")).toBeVisible();
      await page.getByRole("button", { name: "Edit identitas kas" }).click();
      await expect(page.getByLabel("Slug portal")).toHaveAttribute(
        "readonly",
        "",
      );
      await page.keyboard.press("Escape");
      await expect(page.getByLabel("Alamat publik")).toHaveValue(
        process.env.APP_ORIGIN + "/member/" + slug,
      );
      await page
        .context()
        .grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.getByRole("button", { name: "Salin tautan" }).click();
      await expect(page.getByText("Tautan disalin.")).toBeVisible();
      await capture(page, "customer-transparansi", "Transparansi");

      const html = await visitor.request.get("/member/" + slug);
      expect(html.status()).toBe(200);
      expect(html.headers()["cache-control"]).toContain("no-store");
      expect(html.headers()["x-robots-tag"]).toContain("noindex");
      expect(html.headers()["referrer-policy"]).toBe("no-referrer");
      const markup = await html.text();
      expect(markup).not.toMatch(/Info privat|Anggota Privat Uji|PRIVAT-UJI/);
      expect(markup).not.toContain(entry.id);
      expect(markup).not.toContain(customer.id);
      const privateHtml = await page.request.get("/dashboard/reports");
      expect(privateHtml.headers()["cache-control"]).toContain("no-store");

      const published = await (
        await visitor.request.get("/api/public/" + slug)
      ).json();
      expect(published.data.balance).toBe("200000");
      expect(published.data.transactions).toEqual([
        { day: today, amount: "200000", direction: "INCOME", kind: "OPENING" },
      ]);
      expect(JSON.stringify(published)).not.toMatch(
        /Info privat|Anggota Privat|tenant_id|token|audit/,
      );
      await visitor.goto("/member/" + slug);
      await capture(visitor, "portal-anggota", name);

      await visitor
        .getByRole("link", { name: "Kirim bukti pembayaran" })
        .click();
      await capture(visitor, "portal-bukti", "Kirim bukti pembayaran");
      await visitor
        .getByLabel("Kode anggota", { exact: true })
        .fill("PRIVAT-UJI");
      await visitor.getByRole("button", { name: "Cari tagihan" }).click();
      await visitor
        .getByLabel("Foto bukti transfer")
        .setInputFiles({
          name: "bukti-uji.png",
          mimeType: "image/png",
          buffer: await sharp({
            create: { width: 8, height: 8, channels: 3, background: "white" },
          })
            .png()
            .toBuffer(),
        });
      await submitMemberProof(visitor, slug);

      await dashboardLink(page, "Verifikasi");
      await expect(
        page.getByText("Menunggu verifikasi", { exact: false }).last(),
      ).toBeVisible();
      await capture(page, "customer-verifikasi", "Verifikasi bukti");
      await dashboardLink(page, "Laporan");
      const filters = page.getByRole("region", { name: "Filter laporan" });
      await filters.getByRole("link",{name:"Bulan ini",exact:true}).click();
      await expect(page).toHaveURL(/[?]preset=this-month/);
      await filters.getByRole("button",{name:"Kustom"}).click();
      await filters.getByLabel("Dari tanggal").fill(today);
      await filters.getByLabel("Sampai tanggal").fill(today);
      await filters.getByRole("button", { name: "Terapkan periode" }).click();
      await expect(page).toHaveURL(/[?]from=/);
      await capture(page, "customer-laporan", "Laporan");

      for (const [format, prefix] of [
        ["PDF", "%PDF"],
        ["CSV", "\uFEFF"],
      ]) {
        const link = page.getByRole("link", {
          name: "Unduh " + format,
          exact: true,
        });
        const linkUrl = await link.getAttribute("href");
        const response = await page.request.get(linkUrl!);
        expect(response.status(), "Unduhan " + format).toBe(200);
        const downloading = page.waitForEvent("download");
        await link.click();
        const download = await downloading;
        const content = await readFile((await download.path())!, "utf8");
        expect(content.startsWith(prefix)).toBe(true);
        if (format === "PDF")
          await download.saveAs(test.info().outputPath("laporan-privat.pdf"));
        if (format === "CSV") {
          expect(content).toContain('"\'=Info privat"');
          expect(content).toContain('"Saldo akhir",200000');
        }
      }

      await visitor.goto("/member/" + slug);
      await visitor.getByRole("link", { name: "Lihat laporan publik" }).click();
      await capture(visitor, "portal-laporan", "Laporan publik");
      const publicCsv = await visitor
        .getByRole("link", { name: "Unduh CSV" })
        .getAttribute("href");
      const publicPdf = await visitor
        .getByRole("link", { name: "Unduh PDF" })
        .getAttribute("href");
      expect(await (await visitor.request.get(publicCsv!)).text()).not.toMatch(
        /Info privat|Anggota Privat/,
      );
      const publicPdfBytes = await (
        await visitor.request.get(publicPdf!)
      ).body();
      expect(publicPdfBytes.subarray(0, 4).toString()).toBe("%PDF");
      await writeFile(
        test.info().outputPath("laporan-publik.pdf"),
        publicPdfBytes,
      );
      const exportUrl = "/api/customer/export?format=csv";
      // An admin session alone supplies no customer cookie. Replaying the
      // valid admin token in the customer namespace must also be rejected.
      expect((await request.get(exportUrl)).status()).toBe(401);
      const adminCookie = (await request.storageState()).cookies.find(
        ({ name }) => name === sessionCookies.admin,
      );
      expect(adminCookie).toBeDefined();
      const replay = await request.get(exportUrl, {
        headers: { Cookie: sessionCookies.customer + "=" + adminCookie!.value },
      });
      expect(replay.status()).toBe(403);

      for (const [key, title, screen] of [
        ["members", "Anggota", "anggota"],
        ["categories", "Kategori", "kategori"],
        ["contributions", "Jenis iuran", "iuran"],
        ["rates", "Riwayat tarif", "tarif"],
        ["invoices", "Tagihan dan tunggakan", "tagihan"],
        ["payments", "Pembayaran", "pembayaran"],
        ["bookings", "Booking pembayaran", "booking"],
        ["activity", "Aktivitas kas", "aktivitas"],
        ["settings", "Pengaturan", "pengaturan"],
      ]) {
        await page.goto("/dashboard/" + key);
        if (key === "members") {
          const filters = page.getByRole("form", { name: "Filter hasil" });
          await expect(filters).toBeVisible();
          const search = await filters.getByRole("searchbox").boundingBox();
          const advanced = await filters.getByRole("button", { name: "Filter", exact: true }).boundingBox();
          const apply = await filters.getByRole("button", { name: "Terapkan", exact: true }).boundingBox();
          expect(search).not.toBeNull();
          expect(advanced).not.toBeNull();
          expect(apply).not.toBeNull();
          if (size.name === "mobile") {
            expect(advanced!.y).toBeGreaterThan(search!.y);
            expect(Math.abs(advanced!.y - apply!.y)).toBeLessThanOrEqual(1);
          } else {
            expect(Math.abs(search!.y - apply!.y)).toBeLessThanOrEqual(1);
          }
          const actions = page.locator(".cash-member-actions").first();
          await expect(actions.getByRole("link", { name: "Lihat detail anggota" })).toBeVisible();
          const edit = actions.getByRole("button", { name: "Ubah identitas" });
          const changeStatus = actions.getByRole("button", { name: "Nonaktifkan anggota" });
          await expect(edit).toBeVisible();
          await expect(changeStatus).toBeVisible();
          const editBounds = await edit.boundingBox();
          const statusBounds = await changeStatus.boundingBox();
          expect(editBounds).not.toBeNull();
          expect(statusBounds).not.toBeNull();
          expect(Math.abs(editBounds!.y - statusBounds!.y)).toBeLessThanOrEqual(1);
        }
        await capture(page, "customer-" + screen, title);
      }

      const admins = await browser.newContext({
        baseURL: process.env.APP_ORIGIN,
        viewport,
        storageState: await request.storageState(),
      });
      const adminPage = await admins.newPage();
      try {
        await adminPage.goto("/admin");
        await expect(adminPage.locator(".cash-admin-summary")).toBeVisible();
        const hero = await adminPage.locator(".cash-admin-hero").boundingBox();
        const metrics = await adminPage.locator(".cash-admin-metrics").boundingBox();
        expect(hero).not.toBeNull();
        expect(metrics).not.toBeNull();
        if (size.name === "desktop") expect(metrics!.x).toBeGreaterThan(hero!.x);
        else expect(metrics!.y).toBeGreaterThan(hero!.y);
        await capture(adminPage, "admin-ringkasan", "Ringkasan");
        for (const [key, title] of [
          ["pelanggan", "Pelanggan"],
          ["paket", "Paket Langganan"],
          ["langganan", "Langganan"],
          ["monitoring", "Monitoring"],
        ]) {
          await dashboardLink(adminPage, title);
          await capture(adminPage, "admin-" + key, title);
        }
        await adminPage.getByLabel("Buka menu akun", { exact: true }).click();
        const changePassword = adminPage.getByRole("link", { name: "Ganti kata sandi", exact: true });
        await expect(changePassword).toHaveAttribute("href", "/admin/change-password");
        await changePassword.click();
        await expect(adminPage).toHaveURL(/\/admin\/change-password$/);
        await capture(adminPage, "admin-pengaturan", "Ganti kata sandi");
      } finally {
        await admins.close();
      }

      await post(page.request, "/api/customer/portal", {
        action: "PUBLIC_ENTRY",
        entryId: entry.id,
        visible: false,
      });
      expect(
        (await (await visitor.request.get("/api/public/" + slug)).json()).data
          .transactions,
      ).toEqual([]);
      await post(request, "/api/admin/accounts", {
        customerId: customer.id,
        action: "SUSPEND",
      });
      expect((await visitor.request.get(publicCsv!)).status()).toBe(404);
      await visitor.goto("/member/" + slug);
      await capture(visitor, "portal-tidak-tersedia", "Halaman tidak tersedia");
      await post(request, "/api/admin/accounts", {
        customerId: customer.id,
        action: "RESTORE",
      });
      expect((await visitor.request.get("/api/public/" + slug)).status()).toBe(
        200,
      );
      expect(plan.id).toBeTruthy();
      expect(errors).toEqual([]);
    } finally {
      await visitors.close();
    }
  });
}
