import test from "node:test";
import assert from "node:assert/strict";
import { presentPlans } from "../../src/app/plan-presentation";

const plans = [
  { name: "Tahunan", days: 365, price: "199000" },
  { name: "Semester", days: 180, price: "119000" },
  { name: "Bulanan", days: 30, price: "25000" },
  { name: "Triwulan", days: 90, price: "69000" },
];

test("sort by total price and calculate live savings from monthly price", () => {
  const result = presentPlans(plans);
  assert.deepEqual(result.map((p) => p.name), ["Bulanan", "Triwulan", "Semester", "Tahunan"]);
  assert.deepEqual(result.map((p) => p.savings), [0, 8, 21, 34]);
  assert.deepEqual(result.filter((p) => p.bestValue).map((p) => p.name), ["Tahunan"]);
  assert.equal(plans[0].name, "Tahunan");
});

test("sort by actual price even if duration order differs; never show invented discounts", () => {
  const result = presentPlans([{name: "Custom", days: 45, price: "10000"}, ...plans]);
  assert.equal(result[0].name, "Custom");
  assert.equal(result[0].savings, 0);
  assert.equal(result.some((p) => p.bestValue), false);
  assert.equal(presentPlans(plans.filter((p) => p.days !== 30)).every((p) => !p.savings && !p.bestValue), true);
  assert.deepEqual(presentPlans([]), []);
});

test("price changes, equal prices and large integer values are handled exactly", () => {
  const result = presentPlans([{name: "Monthly", days: 30, price: "10000"}, {name: "Annual", days: 365, price: "150000"}]);
  assert.equal(result[1].savings, 0);
  assert.equal(result[1].bestValue, false);
  const large = presentPlans([{name: "B", days: 90, price: "9007199254740993"}, {name: "A", days: 90, price: "9007199254740992"}]);
  assert.equal(large[0].name, "A");
});

test("only admin descriptions are displayed; empty or missing descriptions stay empty", () => {
  const result = presentPlans([
    { ...plans[2], description: "  Untuk komunitas kecil.  " },
    { ...plans[3], description: "" },
    { ...plans[0], description: "  " },
    plans[1],
    { name: "Custom", days: 45, price: "50000" },
  ]);
  assert.equal(result[0].description, "Untuk komunitas kecil.");
  assert.deepEqual(result.slice(1).map((p) => p.description), ["", "", "", ""]);
  assert.equal(presentPlans([{...plans[2], price: "0"}, ...plans]).every((p) => !p.savings && !p.bestValue), true);
});

test("reference and monthly equivalent use actual configured prices and integer rupiah", () => {
 const result=presentPlans(plans);
 assert.deepEqual(result.map(p=>p.referencePrice),[null,"75000","150000","300000"]);
 assert.deepEqual(result.map(p=>p.monthlyPriceEquivalent),[null,"23000","19833","16583"]);
 assert.equal(presentPlans([{name:"Custom",days:45,price:"1000"}])[0].monthlyPriceEquivalent,null);
 assert.equal(presentPlans(plans.filter(p=>p.days!==30))[0].referencePrice,null);
});
