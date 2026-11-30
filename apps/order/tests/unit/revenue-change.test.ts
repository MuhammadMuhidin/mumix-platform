import {test} from "node:test";
import assert from "node:assert/strict";
import {revenueChange} from "../../src/modules/report/revenue-change.ts";
test("revenue change expresses direction and unsigned difference",()=>{
 assert.deepEqual(revenueChange(0n,122600n),{kind:"down",amount:122600n,percent:"100%"});
 assert.deepEqual(revenueChange(125n,100n),{kind:"up",amount:25n,percent:"25%"});
 assert.deepEqual(revenueChange(75n,100n),{kind:"down",amount:25n,percent:"25%"});
 assert.deepEqual(revenueChange(100n,100n),{kind:"same",amount:0n,percent:null});
});
test("zero baseline never divides by zero",()=>{
 assert.deepEqual(revenueChange(100n,0n),{kind:"unavailable",amount:100n,percent:null});
 assert.deepEqual(revenueChange(0n,0n),{kind:"unavailable",amount:0n,percent:null});
});
test("percentage formatting rounds and handles large exact amounts",()=>{
 assert.equal(revenueChange(4n,3n).percent,"33,3%");
 assert.equal(revenueChange(10001n,10000n).percent,"<0,1%");
 assert.equal(revenueChange(100000000000000000000n,50000000000000000000n).percent,"100%");
});
