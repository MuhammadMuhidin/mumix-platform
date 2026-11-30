import {test} from "node:test";
import assert from "node:assert/strict";
import {pageNumber,pageWindow} from "../../src/shared/pagination.ts";
test("page input is bounded and rejects invalid values",()=>{
 for(const value of [undefined,null,"","-1","1.5","Infinity","1000000",["2"]])assert.equal(pageNumber(value),1);
 assert.equal(pageNumber("0"),1);assert.equal(pageNumber("12"),12);
});
test("pagination includes all results and clamps out of range",()=>{
 assert.deepEqual(pageWindow(3,101),{page:3,pages:3,skip:100,take:50,count:101});
 assert.deepEqual(pageWindow(99,51),{page:2,pages:2,skip:50,take:50,count:51});
 assert.deepEqual(pageWindow(1,0),{page:1,pages:1,skip:0,take:50,count:0});
});
