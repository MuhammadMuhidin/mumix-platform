import {test} from "node:test";
import assert from "node:assert/strict";
import {fromHours,sameSchedule,validSchedule} from "../../src/modules/tenant/schedule-draft.ts";

test("closed schedules ignore inactive time fields",()=>{
 assert.equal(sameSchedule(fromHours(),{mode:"closed",open:600,close:1200}),true);
 assert.equal(sameSchedule(fromHours(),{mode:"full",open:540,close:1260}),false);
});
test("day snapshots detect changed hours and modes",()=>{
 const old=fromHours({open_minute:540,close_minute:1260,all_day:false});
 assert.equal(sameSchedule(old,{...old,open:600}),false);
 assert.equal(sameSchedule(old,{...old,mode:"full"}),false);
 assert.equal(sameSchedule(old,{...old}),true);
});
test("midnight and overnight are valid but equal custom hours are not",()=>{
 assert.equal(validSchedule({mode:"custom",open:1200,close:120}),true);
 assert.equal(validSchedule({mode:"custom",open:540,close:1440}),true);
 assert.equal(validSchedule({mode:"custom",open:540,close:540}),false);
 assert.equal(validSchedule({mode:"full",open:0,close:0}),true);
 assert.equal(validSchedule({mode:"custom",open:-1,close:1440}),false);
});
