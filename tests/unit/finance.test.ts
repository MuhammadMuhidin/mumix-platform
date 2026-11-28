import test from "node:test";
import assert from "node:assert/strict";
import {
  formatMoney,
  rupiah,
  businessDate,
} from "../../src/modules/finance/input";
import { localDate } from "../../src/modules/finance/queries";
test("IDR eksak, tanggal kalender dan batas hari di zona kas", () => {
  for (const value of [
    0,
    1,
    0.1,
    "0",
    "01",
    "-1",
    "1.0",
    "1e6",
    "9223372036854775808",
    "nan",
  ])
    assert.equal(rupiah.safeParse(value).success, false);
  assert.equal(rupiah.parse("9223372036854775807"), "9223372036854775807");
  assert.match(formatMoney("9007199254740993"), /9\.007\.199\.254\.740\.993/);
  assert(!businessDate.safeParse("2025-02-29").success);
  const instant = new Date("2026-01-31T17:00:00Z");
  assert.equal(localDate(instant, "Asia/Jakarta"), "2026-02-01");
  assert.equal(localDate(instant, "UTC"), "2026-01-31");
});

import { resolvePeriod } from "../../src/modules/report/period";
test("periode laporan dipotong pada tanggal kas, sama dengan laporan publik", () => {
  assert.deepEqual(resolvePeriod({ from: "2026-11-01", to: "2026-12-31" }, "2026-11-29"), { from: "2026-11-01", to: "2026-11-29" });
  assert.throws(() => resolvePeriod({ month: "2026-12" }, "2026-11-29"));
});
