import {test} from "node:test";
import assert from "node:assert/strict";
import {resolveHistoryDate,HISTORY_PAGE_SIZE} from "../../src/modules/payment/history-date.ts";
import {pageWindow} from "../../src/shared/pagination.ts";
test("history defaults to the outlet's current date and supports yesterday",()=>{
 assert.equal(resolveHistoryDate(undefined,"2026-12-01","2026-11-30"),"2026-12-01");
 assert.equal(resolveHistoryDate("yesterday","2026-12-01","2026-11-30"),"2026-11-30");
 assert.equal(resolveHistoryDate("2026-10-15","2026-12-01","2026-11-30"),"2026-10-15");
});
test("invalid and future dates safely fall back to today",()=>{
 for(const value of ["2026-02-30","2027-01-01","0000-01-01","not-a-date",["2026-11-30"]])assert.equal(resolveHistoryDate(value,"2026-12-01","2026-11-30"),"2026-12-01");
 assert.equal(resolveHistoryDate("2024-02-29","2026-12-01","2026-11-30"),"2024-02-29");
});
test("history uses 20 rows without changing shared queue pagination",()=>{
 assert.deepEqual(pageWindow(2,25,HISTORY_PAGE_SIZE),{page:2,pages:2,skip:20,take:20,count:25});
 assert.equal(pageWindow(1,25).take,50);
});
