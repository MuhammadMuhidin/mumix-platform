import assert from "node:assert/strict";
import test from "node:test";
import { renderPdf, wrapPdfText } from "../../src/modules/report/pdf";

test("PDF wraps words and unbroken references without truncating them", () => {
  const measure = (text: string) => [...text].length;
  const token = "ABC123".repeat(100);
  const lines = wrapPdfText(token, 13, measure);
  assert.equal(lines.join(""), token);
  assert.ok(lines.every(line => measure(line) <= 13));
  assert.deepEqual(wrapPdfText("Nama panjang\nLunas", 12, measure), ["Nama panjang", "Lunas"]);
});

test("PDF renders long values, precise bigint amounts, empty sections and many pages", async () => {
  const pdf = await renderPdf({
    title: "Laporan kas pengujian", from: "2026-01-01", to: "2026-01-31",
    asOf: "2026-02-01T00:00:00Z", timezone: "Asia/Jakarta", privacy: "Privat",
    sections: [
      { heading: "Transaksi", columns: ["Tanggal", "Arah", "Jenis", "Keterangan", "Nominal (IDR)"],
        rows: Array.from({ length: 60 }, () => ["2026-01-01", "Pemasukan", "Transaksi langsung",
          "Referensi".repeat(55), { rupiah: "9223372036854775807" }]) },
      { heading: "Lainnya", columns: ["Uraian", "Nominal (IDR)"], rows: [] },
    ],
  });
  const bytes = Buffer.from(pdf);
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.ok((bytes.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length > 1);
});
