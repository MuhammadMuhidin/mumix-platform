import {test} from "node:test";
import assert from "node:assert/strict";
import {monthlyEquivalent,savingsTenths} from "../../src/modules/subscription/plan-pricing.ts";
test("reference price is optional and must exceed sale price",()=>{
 assert.equal(savingsTenths(69000n,null),null);
 assert.equal(savingsTenths(69000n,69000n),null);
 assert.equal(savingsTenths(69000n,60000n),null);
 assert.equal(savingsTenths(359000n,414000n),133);
 assert.equal(savingsTenths(649000n,828000n),216);
 assert.equal(savingsTenths(1n,1000000000000n),999);
 assert.equal(savingsTenths(0n,1000000000000n),1000);
});
test("monthly display is informational and rounds integer rupiah",()=>{
 assert.equal(monthlyEquivalent(69000n,30),null);
 assert.equal(monthlyEquivalent(69000n,1),null);
 assert.equal(monthlyEquivalent(359000n,180),59833n);
 assert.equal(monthlyEquivalent(649000n,365),54083n);
 assert.equal(monthlyEquivalent(120000n,60),60000n);
 assert.equal(monthlyEquivalent(1n,0),null);
});
