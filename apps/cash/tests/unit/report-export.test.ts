import assert from "node:assert/strict";
import test from "node:test";
import { renderCsv } from "../../src/modules/report/export";

test("CSV has a UTF-8 BOM while preserving formula and precision protections", () => {
  const csv = renderCsv({
    title: "Laporan",
    from: "2026-01-01",
    to: "2026-01-31",
    asOf: "2026-02-01T00:00:00Z",
    timezone: "Asia/Jakarta",
    privacy: "Privat",
    sections: [{
      heading: "Transaksi",
      columns: ["Keterangan", "Nominal"],
      rows: [["=1+1", { rupiah: "9223372036854775807" }]],
    }],
  });
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("\"'=1+1\",\"'9223372036854775807\""));
});
