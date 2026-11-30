import {test} from "node:test";
import assert from "node:assert/strict";
import {shiftDate,previousPeriod,reportPresets,resolveReportPeriod} from "../../src/modules/report/period.ts";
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
 assert.equal(presets[0].to,presets[3].to);
 for(const preset of presets){
  const selected=resolveReportPeriod(defaults,{period:preset.id,from:preset.from,to:preset.to});
  assert.equal(selected.period,preset.id);
  assert.equal(presets.filter(p=>p.id===selected.period).length,1);
 }
 assert.deepEqual(resolveReportPeriod(defaults,{}),{period:"thismonth",...defaults});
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
