import {test} from "node:test";
import assert from "node:assert/strict";
import {shiftDate,previousPeriod} from "../../src/modules/report/period.ts";
test("previous equal length period and UTC calendar arithmetic",()=>{
 assert.equal(shiftDate("2026-12-01",-1),"2026-11-30");
 assert.deepEqual(previousPeriod("2026-11-01","2026-11-30"),{from:"2026-10-02",to:"2026-10-31"});
 assert.deepEqual(previousPeriod("2028-03-01","2028-03-01"),{from:"2028-02-29",to:"2028-02-29"});
 assert.throws(()=>previousPeriod("2026-11-02","2026-11-01"));
});
