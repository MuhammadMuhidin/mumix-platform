import assert from "node:assert/strict";
import { test } from "node:test";
import { monthPeriod, csvCell, expiryWindow } from "../../src/modules/customer-admin/reporting.ts";
import { HISTORY_PAGE_SIZE, resolveHistoryDate } from "../../src/modules/payment/history-date.ts";
import { pageNumber, pageWindow } from "../../src/shared/pagination.ts";
import { shiftDate, previousPeriod, reportPresets, resolveReportPeriod, monthEnd, elapsedComparison } from "../../src/modules/report/period.ts";
import { revenueChange } from "../../src/modules/report/revenue-change.ts";
import { workbook } from "../../src/modules/report/xlsx.ts";

test("admin monthly reports and expiry use Jakarta boundaries independent of system time", () => {
  const now = new Date("2026-11-30T17:00:00Z");
  const period = monthPeriod(undefined, now);
  assert.equal(period.month, "2026-12");
  assert.equal(period.start.toISOString(), "2026-11-30T17:00:00.000Z");
  assert.equal(period.end.toISOString(), "2026-12-31T17:00:00.000Z");
  assert.equal(monthPeriod("2026-13", now).month, "2026-12");
  assert.equal(monthPeriod("2028-02", now).end.toISOString(), "2028-02-29T17:00:00.000Z");
  assert.equal(expiryWindow(now).toISOString(), "2026-12-07T17:00:00.000Z");
});
test("CSV protects spreadsheet formulas and preserves escaped quotes", () => {
  for (const value of ["=1+1", "  @SUM(A1)", "+1", "-1", "\ttext"])
    assert.equal(csvCell(value), "\"" + "'" + value + "\"");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell(69000n), '"69000"');
});
test("payment history uses valid outlet-local dates and a dedicated page size", () => {
  const today = "2026-12-01", yesterday = "2026-11-30";
  for (const invalid of [undefined, "2026-02-30", "2027-01-01", "0000-01-01", "not-a-date", ["2026-11-30"]])
    assert.equal(resolveHistoryDate(invalid, today, yesterday), today);
  assert.equal(resolveHistoryDate("yesterday", today, yesterday), yesterday);
  assert.equal(resolveHistoryDate("2026-10-15", today, yesterday), "2026-10-15");
  assert.equal(resolveHistoryDate("2024-02-29", today, yesterday), "2024-02-29");
  assert.deepEqual(pageWindow(2, 25, HISTORY_PAGE_SIZE), { page: 2, pages: 2, skip: 20, take: 20, count: 25 });
  assert.equal(pageWindow(1, 25).take, 50);
});
test("pagination normalizes unsafe queries and clamps pages without dropping the last item", () => {
  for (const value of [undefined, null, "", "-1", "1.5", "Infinity", "1000000", ["2"], "0"])
    assert.equal(pageNumber(value), 1);
  assert.equal(pageNumber("12"), 12);
  assert.equal(pageNumber("999999"), 999999);
  assert.deepEqual(pageWindow(3, 101), { page: 3, pages: 3, skip: 100, take: 50, count: 101 });
  assert.deepEqual(pageWindow(99, 51), { page: 2, pages: 2, skip: 50, take: 50, count: 51 });
  assert.deepEqual(pageWindow(1, 0), { page: 1, pages: 1, skip: 0, take: 50, count: 0 });
});
test("report comparison uses equal-length calendar periods including leap days", () => {
  assert.equal(shiftDate("2026-12-01", -1), "2026-11-30");
  assert.deepEqual(previousPeriod("2026-11-01", "2026-11-30"), { from: "2026-10-02", to: "2026-10-31" });
  assert.deepEqual(previousPeriod("2028-03-01", "2028-03-01"), { from: "2028-02-29", to: "2028-02-29" });
  assert.throws(() => previousPeriod("2026-11-02", "2026-11-01"), RangeError);
  assert.throws(() => previousPeriod("2025-01-01", "2026-12-31"), RangeError);
  for (const [date, end] of [["2026-02-01", "2026-02-28"], ["2028-02-29", "2028-02-29"], ["2026-04-15", "2026-04-30"], ["2026-12-01", "2026-12-31"]]) {
    assert.equal(monthEnd(date), end);
    assert.equal(resolveReportPeriod({ from: date.slice(0, 8) + "01", to: date }, { period: "thismonth" }).to, end);
  }
});
test("report preset identity is distinct even when dates coincide and custom dates remain fixed", () => {
  const first = { from: "2026-12-01", to: "2026-12-01" };
  const presets = reportPresets(first);
  assert.equal(presets[0].from, presets[3].from);
  assert.equal(presets[3].to, "2026-12-31");
  assert.equal(new Set(presets.map(p => p.id)).size, presets.length);
  for (const preset of presets)
    assert.deepEqual(resolveReportPeriod(first, { period: preset.id, from: preset.from, to: preset.to }), { period: preset.id, from: preset.from, to: preset.to });
  assert.deepEqual(resolveReportPeriod(first, {}), { period: "thismonth", from: first.from, to: "2026-12-31" });
  for (const raw of [{ period: "custom", ...first }, first, { period: "unknown", ...first }])
    assert.deepEqual(resolveReportPeriod(first, raw), { period: "custom", ...first });
  const next = { from: first.from, to: "2026-12-02" };
  assert.deepEqual(resolveReportPeriod(next, { period: "today", ...first }), { period: "today", from: next.to, to: next.to });
  assert.deepEqual(resolveReportPeriod(next, { period: "last7days" }), { period: "last7days", from: "2026-11-26", to: next.to });
  assert.deepEqual(resolveReportPeriod(next, { period: "custom", from: "2026-11-01", to: "2026-11-30" }), { period: "custom", from: "2026-11-01", to: "2026-11-30" });
});
test("comparison excludes future days while preserving the selected reporting range", () => {
  const from = "2026-12-01", to = "2026-12-31";
  assert.deepEqual(elapsedComparison(from, to, from), { from: "2026-11-30", to: "2026-11-30" });
  assert.deepEqual(elapsedComparison(from, to, "2026-12-10"), { from: "2026-11-21", to: "2026-11-30" });
  assert.deepEqual(elapsedComparison(from, to, to), previousPeriod(from, to));
  assert.deepEqual(elapsedComparison("2026-11-01", "2026-11-30", "2026-12-10"), previousPeriod("2026-11-01", "2026-11-30"));
  assert.equal(elapsedComparison("2026-12-20", to, "2026-12-10"), null);
});
test("revenue direction and percentages preserve exact bigint differences", () => {
  for (const [current, prior, expected] of [
    [0n, 122600n, { kind: "down", amount: 122600n, percent: "100%" }],
    [125n, 100n, { kind: "up", amount: 25n, percent: "25%" }],
    [75n, 100n, { kind: "down", amount: 25n, percent: "25%" }],
    [100n, 100n, { kind: "same", amount: 0n, percent: null }],
    [100n, 0n, { kind: "unavailable", amount: 100n, percent: null }],
    [0n, 0n, { kind: "unavailable", amount: 0n, percent: null }],
  ] as const) assert.deepEqual(revenueChange(current, prior), expected);
  assert.equal(revenueChange(4n, 3n).percent, "33,3%");
  assert.equal(revenueChange(10001n, 10000n).percent, "<0,1%");
  assert.equal(revenueChange(100000000000000000000n, 50000000000000000000n).percent, "100%");
});
test("XLSX stores untrusted text as inline strings and amounts as numeric cells", () => {
  const bytes = workbook([["=1+1", "A&B <menu>", 20000n]]);
  assert.equal(bytes.readUInt32LE(0), 0x04034b50);
  const xml = bytes.toString("utf8");
  assert.match(xml, /t="inlineStr"><is><t xml:space="preserve">=1\+1/);
  assert.match(xml, /A&amp;B &lt;menu&gt;/);
  assert.match(xml, /<v>20000<\/v>/);
  assert.doesNotMatch(xml, /<f>/);
  assert.equal(bytes.readUInt32LE(bytes.length - 22), 0x06054b50);
  assert.throws(() => workbook([Array(31).fill("x")]), RangeError);
  assert.throws(() => workbook(Array(5002).fill([])), RangeError);
});
