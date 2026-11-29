import { test } from "node:test";
import assert from "node:assert/strict";
import { validSlug } from "../../src/modules/tenant/slug.ts";
import { calculateTotals, cashChange } from "../../src/modules/order/pricing.ts";
import { isOpen } from "../../src/modules/tenant/hours.ts";
import { extendSubscription } from "../../src/modules/subscription/period.ts";
test("slug rejects reserved names and unsafe path values", () => {
  assert.equal(validSlug("kopi-senja"), true);
  for (const slug of ["api","login","Admin","../cash","a--b","a_b","ab","-kopi","kopi-","a".repeat(64)]) assert.equal(validSlug(slug), false);
});
test("server pricing supports quantity, additions, tax base and half-up rounding", () => {
  const lines = [{unitPrice: 20000, quantity: 1, additions: []}, {unitPrice: 5000, quantity: 2, additions: [1000]}];
  assert.deepEqual(calculateTotals(lines, {serviceBps: 500, taxBps: 1000, taxBase: "SUBTOTAL_WITH_SERVICE"}), {subtotal:32000, serviceFee:1600, tax:3360,total:36960});
  assert.equal(calculateTotals([{unitPrice: 5,quantity:1,additions:[]}], {serviceBps:0,taxBps:1000,taxBase:"SUBTOTAL"}).tax, 1);
  assert.equal(cashChange(30000,50000), 20000);
});
test("invalid amounts and insufficient cash are rejected", () => {
  const policy = {serviceBps:0,taxBps:0,taxBase:"SUBTOTAL"} as const;
  for (const unitPrice of [-1,0.5,Infinity,NaN,1e15]) assert.throws(()=>calculateTotals([{unitPrice,quantity:1,additions:[]}],policy));
  assert.throws(()=>calculateTotals([],policy));
  assert.throws(()=>cashChange(50000,30000));
  assert.throws(()=>calculateTotals([{unitPrice:1,quantity:0,additions:[]}],policy));
});
test("operating hours include overnight and closure override", () => {
  const hours = [{weekday:1,openMinute:1200,closeMinute:120,allDay:false}];
  assert.equal(isOpen(hours,1,1199,false),false);
  assert.equal(isOpen(hours,1,1200,false),true);
  assert.equal(isOpen(hours,2,119,false),true);
  assert.equal(isOpen(hours,2,120,false),false);
  assert.equal(isOpen(hours,2,0,true),false);
  assert.equal(isOpen([{weekday:0,openMinute:0,closeMinute:0,allDay:true}],0,1439,false),true);
});
test("renewal extends active subscription without reviving elapsed time", () => {
  const now = new Date("2026-11-30T00:00:00Z");
  assert.equal(extendSubscription(now,new Date("2026-12-10T00:00:00Z"),30).toISOString(),"2027-01-09T00:00:00.000Z");
  assert.equal(extendSubscription(now,new Date("2026-11-29T00:00:00Z"),30).toISOString(),"2026-12-30T00:00:00.000Z");
  assert.throws(()=>extendSubscription(now,null,0));
});
