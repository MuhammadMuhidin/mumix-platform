import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateTotals, cashChange } from "../../src/modules/order/pricing.ts";
import { orderInput } from "../../src/modules/order/input.ts";
import { findSnapshot, sameSelection } from "../../src/modules/order/snapshot.ts";
import { cashierAlertSamples, ALERT_RATE, ALERT_SECONDS, ALERT_PULSES } from "../../src/modules/order/cashier-alert.ts";

const noFees = { serviceBps: 0, taxBps: 0, taxBase: "SUBTOTAL" } as const;
const line = { unitPrice: 5000, quantity: 2, additions: [1000] };
test("checkout calculates rupiah from catalog prices, quantities and additions", () => {
  const lines = [{ unitPrice: 20000, quantity: 1, additions: [] }, line];
  assert.deepEqual(calculateTotals(lines, { serviceBps: 500, taxBps: 1000, taxBase: "SUBTOTAL_WITH_SERVICE" }),
    { subtotal: 32000, serviceFee: 1600, tax: 3360, total: 36960 });
  assert.deepEqual(calculateTotals(lines, { serviceBps: 500, taxBps: 1000, taxBase: "SUBTOTAL" }),
    { subtotal: 32000, serviceFee: 1600, tax: 3200, total: 36800 });
  const small = [{ unitPrice: 5, quantity: 1, additions: [] }];
  assert.equal(calculateTotals(small, { ...noFees, taxBps: 1000 }).tax, 1);
  assert.equal(calculateTotals(small, { ...noFees, serviceBps: 1000 }).serviceFee, 1);
  assert.equal(cashChange(30000, 50000), 20000);
  assert.equal(cashChange(30000, 30000), 0);
});
test("checkout rejects invalid money, dimensions and overflowing totals", () => {
  for (const unitPrice of [-1, 0.5, Infinity, NaN, 1e15])
    assert.throws(() => calculateTotals([{ ...line, unitPrice }], noFees), RangeError);
  for (const quantity of [0, -1, 1.5, 101])
    assert.throws(() => calculateTotals([{ ...line, quantity }], noFees), RangeError);
  assert.throws(() => calculateTotals([], noFees), RangeError);
  assert.throws(() => calculateTotals(Array(101).fill(line), noFees), RangeError);
  assert.throws(() => calculateTotals([{ ...line, additions: Array(51).fill(1) }], noFees), RangeError);
  assert.throws(() => calculateTotals([{ ...line, additions: [-1] }], noFees), RangeError);
  assert.throws(() => calculateTotals([{ ...line, unitPrice: 1e12 }], noFees), RangeError);
  assert.throws(() => calculateTotals([line], { ...noFees, taxBps: 10001 }), RangeError);
  assert.throws(() => calculateTotals([line], { ...noFees, serviceBps: -1 }), RangeError);
  assert.throws(() => cashChange(50000, 30000), RangeError);
  assert.throws(() => cashChange(-1, 10), RangeError);
  assert.throws(() => cashChange(1, 1.5), RangeError);
});
const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const payload = {
  requestKey: id(1), receiptToken: "a".repeat(64), guestName: " Tamu ", expectedTotal: 12000,
  lines: [{ menuId: id(2), variantId: null, additionIds: [id(3)], quantity: 2, note: " Tanpa es " }],
};
test("checkout input permits identifiers and expected total but not client-supplied prices", () => {
  const parsed = orderInput.parse(payload);
  assert.equal(parsed.guestName, "Tamu");
  assert.equal(parsed.lines[0].note, "Tanpa es");
  const l = payload.lines[0];
  const invalid = [
    { ...payload, receiptToken: "short" }, { ...payload, requestKey: "bad" },
    { ...payload, expectedTotal: -1 }, { ...payload, expectedTotal: 0.5 },
    { ...payload, lines: [] }, { ...payload, lines: [{ ...l, price: 1 }] },
    { ...payload, lines: [{ ...l, quantity: 101 }] },
    { ...payload, lines: [{ ...l, additionIds: [id(3), id(3)] }] },
    { ...payload, lines: [{ ...l, lineId: id(4) }, { ...l, lineId: id(4) }] },
    { ...payload, total: 1 },
  ];
  for (const value of invalid) assert.equal(orderInput.safeParse(value).success, false);
});
test("existing order lines preserve their own snapshot only for an unchanged selection", () => {
  const first = { lineId: "first", menuId: "menu", variantId: "variant", additionIds: ["a", "b"], unitPrice: 10000 };
  const second = { ...first, lineId: "second", unitPrice: 12000 };
  const snapshots = [first, second];
  assert.equal(findSnapshot({ ...second, additionIds: ["b", "a"] }, snapshots)?.unitPrice, 12000);
  assert.equal(findSnapshot({ menuId: "menu", variantId: "variant", additionIds: ["a", "b"] }, snapshots), undefined);
  assert.equal(findSnapshot({ ...first, variantId: null }, snapshots), undefined);
  assert.equal(findSnapshot({ ...first, menuId: "different" }, snapshots), undefined);
  assert.throws(() => findSnapshot({ ...first, lineId: "foreign" }, snapshots));
  assert.equal(sameSelection(first, { ...first, additionIds: ["a"] }), false);
  assert.deepEqual(first.additionIds, ["a", "b"]);
});
test("cashier alert has five audible pulses, bounded samples and silent gaps", () => {
  const data = cashierAlertSamples();
  assert.equal(data.length, Math.round(ALERT_RATE * ALERT_SECONDS));
  assert.deepEqual(ALERT_PULSES.map(p => p.hz), [1120, 1120, 1520, 1120, 1520]);
  let peak = 0;
  for (const sample of data) {
    assert.ok(Number.isFinite(sample));
    peak = Math.max(peak, Math.abs(sample));
  }
  assert.ok(peak >= 0.7 && peak <= 0.781);
  for (const { start, duration } of ALERT_PULSES) {
    const segment = data.slice(Math.round(start * ALERT_RATE), Math.round((start + duration) * ALERT_RATE));
    assert.ok(segment.some(v => Math.abs(v) > 0.7));
  }
  for (const gap of [0.22, 0.47, 0.8, 1.12, 1.45]) assert.equal(data[Math.round(gap * ALERT_RATE)], 0);
  assert.deepEqual(cashierAlertSamples(), data);
});
