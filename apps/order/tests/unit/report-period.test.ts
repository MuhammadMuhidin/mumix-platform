import {test} from "node:test";
import assert from "node:assert/strict";
import {shiftDate,previousPeriod,reportPresets,resolveReportPeriod,monthEnd,elapsedComparison} from "../../src/modules/report/period.ts";
test("previous equal length period and UTC calendar arithmetic",()=>{
 assert.equal(shiftDate("2026-12-01",-1),"2026-11-30");
 assert.deepEqual(previousPeriod("2026-11-01","2026-11-30"),{from:"2026-10-02",to:"2026-10-31"});
 assert.deepEqual(previousPeriod("2028-03-01","2028-03-01"),{from:"2028-02-29",to:"2028-02-29"});
 assert.throws(()=>previousPeriod("2026-11-02","2026-11-01"));
});

test("report preset identities remain distinct on first day of month",()=>{
 const defaults={from:"2026-12-01",to:"2026-12-01"};
 const presets=reportPresets(defaults);
 assert.equal(presets[0].from,presets[3].from);
 assert.equal(presets[3].to,"2026-12-31");
 for(const preset of presets){
  const selected=resolveReportPeriod(defaults,{period:preset.id,from:preset.from,to:preset.to});
  assert.equal(selected.period,preset.id);
  assert.equal(presets.filter(p=>p.id===selected.period).length,1);
 }
 assert.deepEqual(resolveReportPeriod(defaults,{}),{period:"thismonth",from:"2026-12-01",to:"2026-12-31"});
 assert.deepEqual(resolveReportPeriod(defaults,{period:"custom",...defaults}),{period:"custom",...defaults});
 assert.deepEqual(resolveReportPeriod(defaults,defaults),{period:"custom",...defaults});
 assert.equal(resolveReportPeriod(defaults,{period:"unknown",...defaults}).period,"custom");
});
test("relative presets follow outlet date while manual range stays fixed",()=>{
 const defaults={from:"2026-12-01",to:"2026-12-02"};
 assert.deepEqual(resolveReportPeriod(defaults,{period:"today",from:"2026-12-01",to:"2026-12-01"}),{period:"today",from:"2026-12-02",to:"2026-12-02"});
 assert.deepEqual(resolveReportPeriod(defaults,{period:"last7days"}),{period:"last7days",from:"2026-11-26",to:"2026-12-02"});
 assert.deepEqual(resolveReportPeriod(defaults,{period:"custom",from:"2026-11-01",to:"2026-11-30"}),{period:"custom",from:"2026-11-01",to:"2026-11-30"});
});

test("month ends follow calendar including leap years and December",()=>{
 for(const [date,end] of [["2026-02-01","2026-02-28"],["2028-02-29","2028-02-29"],["2026-04-15","2026-04-30"],["2026-12-01","2026-12-31"]]){
  assert.equal(monthEnd(date),end);
  assert.equal(resolveReportPeriod({from:date.slice(0,8)+"01",to:date},{period:"thismonth"}).to,end);
 }
});
test("comparison excludes future calendar days without changing the report range",()=>{
 assert.deepEqual(elapsedComparison("2026-12-01","2026-12-31","2026-12-01"),{from:"2026-11-30",to:"2026-11-30"});
 assert.deepEqual(elapsedComparison("2026-12-01","2026-12-31","2026-12-10"),{from:"2026-11-21",to:"2026-11-30"});
 assert.deepEqual(elapsedComparison("2026-12-01","2026-12-31","2026-12-31"),previousPeriod("2026-12-01","2026-12-31"));
 assert.deepEqual(elapsedComparison("2026-11-01","2026-11-30","2026-12-10"),previousPeriod("2026-11-01","2026-11-30"));
 assert.equal(elapsedComparison("2026-12-20","2026-12-31","2026-12-10"),null);
});
