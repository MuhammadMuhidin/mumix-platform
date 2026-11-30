import {test} from "node:test";
import assert from "node:assert/strict";
import {formatPercentage,percentageToBps} from "../../src/modules/tenant/fee-percentage.ts";

test("zero and common percentage inputs use exact integer basis points",()=>{
 for(const [input,expected] of [["0",0],["5",500],["2,5",250],["2.55",255],["0.01",1],["11",1100],["100",10000]] as const)assert.equal(percentageToBps(input),expected);
 assert.equal(formatPercentage(0),"0");
 assert.equal(formatPercentage(250),"2.5");
 assert.equal(formatPercentage(255),"2.55");
});
test("all stored basis point values round-trip without losing precision",()=>{
 for(let bps=0;bps<=10000;bps++)assert.equal(percentageToBps(formatPercentage(bps)),bps);
});
test("empty, ambiguous, negative, overly precise and out-of-range inputs are rejected",()=>{
 for(const input of [null,5,""," ","-1","100.01","101","1.001","1e2","5%","2,5.5","NaN","Infinity"])assert.throws(()=>percentageToBps(input));
 for(const bps of [-1,10001,1.5,NaN])assert.throws(()=>formatPercentage(bps));
});
