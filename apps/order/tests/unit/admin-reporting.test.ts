import {test} from "node:test";
import assert from "node:assert/strict";
import {monthPeriod,csvCell,expiryWindow} from "../../src/modules/customer-admin/reporting.ts";
test("Jakarta month rollover and invalid input",()=>{
 const now=new Date("2026-11-30T17:00:00Z");
 const p=monthPeriod(undefined,now);
 assert.equal(p.month,"2026-12");
 assert.equal(p.start.toISOString(),"2026-11-30T17:00:00.000Z");
 assert.equal(p.end.toISOString(),"2026-12-31T17:00:00.000Z");
 assert.equal(monthPeriod("2026-13",now).month,p.month);
 assert.equal(expiryWindow(now).toISOString(),"2026-12-07T17:00:00.000Z");
});
test("CSV protects formula injection and escapes quotes",()=>{
 assert.equal(csvCell('=1+1'),'"\'=1+1"');
 assert.equal(csvCell('  @SUM(A1)'),'"\'  @SUM(A1)"');
 assert.equal(csvCell('a,"b"'),'"a,""b"""');
 assert.equal(csvCell(69000n),'"69000"');
});
