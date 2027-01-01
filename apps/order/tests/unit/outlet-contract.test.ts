import assert from "node:assert/strict";
import { test } from "node:test";
import { validSlug } from "../../src/modules/tenant/slug.ts";
import { isOpen } from "../../src/modules/tenant/hours.ts";
import { fromHours, sameSchedule, validSchedule } from "../../src/modules/tenant/schedule-draft.ts";
import { formatPercentage, percentageToBps } from "../../src/modules/tenant/fee-percentage.ts";
import { extendSubscription } from "../../src/modules/subscription/period.ts";
import { monthlyEquivalent, savingsTenths } from "../../src/modules/subscription/plan-pricing.ts";
import { slugCandidate } from "../../src/shared/password-email/signup.mjs";

test("outlet slugs accept canonical path segments and reject reserved or unsafe values", () => {
  for (const slug of ["kopi-senja", "abc", "a".repeat(63), "kopi-123"]) assert.equal(validSlug(slug), true);
  for (const slug of ["api", "login", "Admin", "../cash", "a--b", "a_b", "ab", "-kopi", "kopi-", "a".repeat(64), "receipt", "dashboard", "auth", "a/b", "a%2fb"])
    assert.equal(validSlug(slug), false, slug);
});
test("signup slug candidates recover from reserved names and non-Latin names", () => {
  for (const name of ["admin", "register", "東京", "é", "a".repeat(100)]) {
    const first = slugCandidate(name);
    const fallback = slugCandidate(name, 1);
    if (name === "admin" || name === "register") assert.equal(validSlug(first), false);
    assert.equal(validSlug(fallback), true, fallback);
  }
});
test("operating hours include overnight windows, midnight, week rollover and pause override", () => {
  const hours = [{ weekday: 1, openMinute: 1200, closeMinute: 120, allDay: false }];
  for (const [day, minute, open] of [[1, 1199, false], [1, 1200, true], [2, 119, true], [2, 120, false], [3, 0, false]] as const)
    assert.equal(isOpen(hours, day, minute, false), open);
  assert.equal(isOpen(hours, 2, 0, true), false);
  assert.equal(isOpen([{ weekday: 0, openMinute: 0, closeMinute: 0, allDay: true }], 0, 1439, false), true);
  assert.equal(isOpen([{ ...hours[0], weekday: 6 }], 0, 0, false), true);
  assert.equal(isOpen([], 1, 600, false), false);
  assert.throws(() => isOpen(hours, 7, 0, false), RangeError);
  assert.throws(() => isOpen(hours, 1, 1440, false), RangeError);
  assert.throws(() => isOpen([{ ...hours[0], closeMinute: 1200 }], 1, 1200, false), RangeError);
});
test("schedule drafts compare active fields, not irrelevant closed-day values", () => {
  const closed = fromHours();
  assert.equal(sameSchedule(closed, { mode: "closed", open: 600, close: 1200 }), true);
  assert.equal(sameSchedule(closed, { mode: "full", open: 540, close: 1260 }), false);
  const custom = fromHours({ open_minute: 540, close_minute: 1260, all_day: false });
  assert.equal(custom.mode, "custom");
  assert.equal(sameSchedule(custom, { ...custom, open: 600 }), false);
  assert.equal(sameSchedule(custom, { ...custom, close: 600 }), false);
  assert.equal(sameSchedule(custom, { ...custom, mode: "full" }), false);
  assert.equal(sameSchedule(custom, { ...custom }), true);
  assert.equal(fromHours({ open_minute: 0, close_minute: 0, all_day: true }).mode, "full");
  for (const [open, close, valid] of [[1200, 120, true], [540, 1440, true], [540, 540, false], [-1, 1440, false], [1440, 1440, false], [1.5, 60, false]] as const)
    assert.equal(validSchedule({ mode: "custom", open, close }), valid);
  assert.equal(validSchedule({ mode: "full", open: 0, close: 0 }), true);
});
test("fee input converts percentages to integer basis points without rounding loss", () => {
  for (const [input, result] of [["0", 0], ["5", 500], ["2,5", 250], ["2.55", 255], ["0.01", 1], ["11", 1100], ["100", 10000], [" 5 ", 500]] as const)
    assert.equal(percentageToBps(input), result);
  assert.equal(formatPercentage(0), "0");
  assert.equal(formatPercentage(250), "2.5");
  assert.equal(formatPercentage(255), "2.55");
  for (let bps = 0; bps <= 10000; bps++) assert.equal(percentageToBps(formatPercentage(bps)), bps);
  for (const input of [null, 5, "", " ", "-1", "100.01", "101", "1.001", "1e2", "5%", "2,5.5", "NaN", "Infinity"])
    assert.throws(() => percentageToBps(input), RangeError);
  for (const bps of [-1, 10001, 1.5, NaN]) assert.throws(() => formatPercentage(bps), RangeError);
});
test("subscription renewals start from the later of now and existing expiry", () => {
  const now = new Date("2026-11-30T00:00:00Z");
  assert.equal(extendSubscription(now, new Date("2026-12-10T00:00:00Z"), 30).toISOString(), "2027-01-09T00:00:00.000Z");
  assert.equal(extendSubscription(now, new Date("2026-11-29T00:00:00Z"), 30).toISOString(), "2026-12-30T00:00:00.000Z");
  assert.equal(extendSubscription(now, null, 1).toISOString(), "2026-12-01T00:00:00.000Z");
  for (const days of [0, -1, 0.5, 3661]) assert.throws(() => extendSubscription(now, null, days), RangeError);
  assert.throws(() => extendSubscription(new Date(NaN), null, 30), RangeError);
  assert.throws(() => extendSubscription(now, new Date(NaN), 30), RangeError);
});
test("plan comparison is optional, uses exact rupiah and cannot advertise false 100 percent savings", () => {
  for (const regular of [null, 69000n, 60000n]) assert.equal(savingsTenths(69000n, regular), null);
  assert.equal(savingsTenths(359000n, 414000n), 133);
  assert.equal(savingsTenths(649000n, 828000n), 216);
  assert.equal(savingsTenths(1n, 1000000000000n), 999);
  assert.equal(savingsTenths(0n, 1000000000000n), 1000);
  assert.equal(savingsTenths(-1n, 10n), null);
  for (const [price, days, monthly] of [[69000n, 30, null], [69000n, 1, null], [359000n, 180, 59833n], [649000n, 365, 54083n], [120000n, 60, 60000n], [1n, 0, null], [-1n, 60, null], [1n, 60.5, null]] as const)
    assert.equal(monthlyEquivalent(price, days), monthly);
});
