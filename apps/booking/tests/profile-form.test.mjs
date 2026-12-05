import test from 'node:test';
import assert from 'node:assert/strict';
import {profile} from '../src/domain/config.mjs';
import {profileDefaults,scheduleFromForm,scheduleToForm,profileValidationMessage,timeToMinute,scheduleSummary,updateScheduleRow,leadTimeInput,leadTimeMinutes,leadTimeUnits,leadTimeDescription,ruleGroups,ruleValues,ruleSimulation,snapshotRules,snapshotRuleRows} from '../src/domain/profile-form.mjs';
const base={...profileDefaults,slug:'studio-test',name:'Studio',timezone:'Asia/Jakarta'};
test('empty schedule is rejected with Indonesian guidance',()=>{
 const parsed=profile.safeParse(base);
 assert.equal(parsed.success,false);
 assert.match(profileValidationMessage(parsed.error.issues[0]),/minimal satu/);
});
test('schedule editor preserves normal, overnight, midnight and split shifts in original order',()=>{
 const schedule=[{day:1,start:540,end:720},{day:1,start:780,end:1020},{day:5,start:1320,end:1560},{day:6,start:1200,end:1440},{day:0,start:0,end:1440}];
 assert.deepEqual(scheduleFromForm(scheduleToForm(schedule)),schedule);
 assert.equal(profile.safeParse({...base,schedule}).success,true);
});
test('invalid time and unconfirmed full day are rejected, and server still rejects overlong periods',()=>{
 for(const row of [{day:1,start:'09:00',end:'09:00',fullDayConfirmed:false},{day:1,start:'25:00',end:'17:00',fullDayConfirmed:false}]){
  const parsed=profile.safeParse({...base,schedule:scheduleFromForm([row])});
  assert.equal(parsed.success,false);
  assert.match(profileValidationMessage(parsed.error.issues[0]),/jam operasional/);
 }
 assert.equal(profile.safeParse({...base,schedule:[{day:1,start:540,end:2460}]}).success,false);
});
test('booking lead time bounds remain enforced',()=>{
 const parsed=profile.safeParse({...base,schedule:[{day:1,start:540,end:1020}],leadMin:60,leadMax:30});
 assert.equal(parsed.success,false);
 assert.match(profileValidationMessage(parsed.error.issues[0]),/maksimal/);
});

test('time parser accepts valid HH:mm and rejects malformed or out-of-range time',()=>{
 /** @type {[string,number][]} */
 const cases=[['00:00',0],['01:05',65],['09:00',540],['17:00',1020],['23:59',1439]];
 for(const [time,minute] of cases)assert.equal(timeToMinute(time),minute,time);
 for(const time of ['24:00','12:60','9:00','09:0','','ab:cd','09:00:00'])assert.ok(Number.isNaN(timeToMinute(time)),time);
});
test('normal, overnight and midnight infer next day; full day requires explicit confirmation',()=>{
 const cases=[
  ['09:00','17:00',false,480,true],
  ['22:00','02:00',false,240,true],
  ['09:00','00:00',false,900,true],
  ['00:00','00:00',true,1440,true],
  ['09:00','09:00',true,1440,true],
  ['09:00','09:00',false,0,false],
  ['09:00','17:00',true,480,true]
 ];
 for(const [start,end,fullDayConfirmed,duration,valid] of cases){
  const schedule=scheduleFromForm([{day:1,start,end,fullDayConfirmed}]);
  assert.equal(schedule[0].end-schedule[0].start,duration);
  assert.equal(profile.safeParse({...base,schedule}).success,valid,start+'–'+end+' '+fullDayConfirmed);
 }
});
test('summary names the actual closing day and preserves independent rows across the week',()=>{
 const rows=[{day:6,start:'22:00',end:'02:15'},{day:0,start:'08:00',end:'17:00'}];
 assert.equal(scheduleSummary(rows[0]),'Sabtu, 22:00 – Minggu, 02:15 · 4 jam 15 menit');
 assert.equal(scheduleSummary(rows[1]),'Minggu, 08:00 – 17:00 · 9 jam');
 assert.deepEqual(scheduleFromForm(rows),[{day:6,start:1320,end:1575},{day:0,start:480,end:1020}]);
 assert.equal(scheduleSummary({day:1,start:'',end:'17:00'}),null);
});
test('saved 24-hour schedules remain confirmed, but changing day or times invalidates confirmation',()=>{
 const [saved]=scheduleToForm([{day:1,start:540,end:1980}]);
 assert.equal(saved.fullDayConfirmed,true);
 assert.match(scheduleSummary(saved),/24 jam/);
 for(const [key,value] of [['day',2],['start','08:00'],['end','10:00']])assert.equal(updateScheduleRow(saved,key,value).fullDayConfirmed,false);
 assert.equal(updateScheduleRow(saved,'end','09:00').fullDayConfirmed,true);
 const changed=updateScheduleRow(saved,'day',2);
 assert.match(scheduleSummary(changed),/Konfirmasi/);
 assert.equal(scheduleFromForm([changed])[0].end,540);
});

test('lead time unit choices and stored defaults are contextual',()=>{
 assert.deepEqual(leadTimeUnits.leadMin,['minute','hour','day']);assert.deepEqual(leadTimeUnits.leadMax,['minute','hour','day']);assert.equal(Object.keys(leadTimeUnits).length,8);
 assert.deepEqual(leadTimeInput('leadMin',30),{unit:'minute',value:'30'});
 assert.deepEqual(leadTimeInput('leadMax',43200),{unit:'day',value:'30'});
 assert.deepEqual(leadTimeInput('leadMax',120),{unit:'hour',value:'2'});
 assert.equal(leadTimeMinutes('leadMin','2','hour'),120);
 assert.equal(leadTimeMinutes('leadMax','90','day'),129600);
 assert.equal(leadTimeMinutes('leadMax','1.5','hour'),90);
});
test('legacy minute values round-trip exactly with permitted units, including fractional hours and days',()=>{
 for(const [key,values] of [['leadMin',[0,1,59,61,1439,10080]],['leadMax',[1,15,59,61,1441,43201,525599,525600]]]){
  for(const minutes of values)for(const unit of leadTimeUnits[key]){
   const input=leadTimeInput(key,minutes,unit);
   assert.equal(leadTimeMinutes(key,input.value,input.unit),minutes);
  }
 }
 assert.equal(leadTimeDescription(1501),'1 hari 1 jam 1 menit');
 assert.equal(leadTimeDescription(0),'0 menit');
});
test('invalid unit and out-of-range inputs do not reach the profile payload',()=>{
 for(const [key,value,unit] of [['leadMax','30','invalid'],['leadMax','0','day'],['leadMax','366','day'],['leadMin','8','day'],['leadMin','-1','minute'],['leadMax','','hour'],['leadMax','Infinity','hour'],['leadMax','0.001','hour']])
  assert.ok(Number.isNaN(leadTimeMinutes(key,value,unit)));
 const config={...base,schedule:[{day:1,start:540,end:1020}],leadMin:leadTimeMinutes('leadMin','2','day'),leadMax:leadTimeMinutes('leadMax','1','day')};
 assert.equal(profile.safeParse(config).success,false);
});

test('all rule controls preserve stored minutes across allowed units and include all nine rules',()=>{
 assert.equal(new Set(ruleGroups.flatMap(g=>g.keys)).size,9);
 for(const key of Object.keys(leadTimeUnits)){
  const mins=profileDefaults[key];
  for(const unit of leadTimeUnits[key]){const v=leadTimeInput(key,mins,unit);assert.equal(leadTimeMinutes(key,v.value,unit),mins);}
 }
 const inputs=Object.fromEntries(Object.keys(leadTimeUnits).map(k=>[k,leadTimeInput(k,profileDefaults[k])]));
 const values=ruleValues(inputs,'2');for(const k of Object.keys(values))assert.equal(values[k],profileDefaults[k]);
 const sim=ruleSimulation(values);assert.equal(sim.bookingDeadline,'13.30');assert.equal(sim.earliestCheckin,'13.45');assert.equal(sim.lateUntil,'14.15');assert.equal(sim.totalUploads,3);assert.equal(sim.bookingHorizon,'30 hari');
 const previous=ruleSimulation({...values,leadMin:2880,lateMinutes:180});assert.equal(previous.bookingDeadline,'2 hari sebelumnya, 14.00');assert.equal(previous.lateUntil,'15.00');
 assert.equal(ruleSimulation({...values,leadMin:60,leadMax:30}),null);
});
test('historical rule detail never borrows current tenant settings',()=>{
 const old=snapshotRules({holdMinutes:30,retryMinutes:10,maxRetries:3,lateMinutes:0});
 assert.equal(old.leadMin,null);assert.equal(old.leadMax,null);assert.equal(old.holdMinutes,30);assert.equal(old.earlyMinutes,15);
 const rows=snapshotRuleRows(old).flatMap(g=>g.rows);
 assert.equal(rows.find(r=>r.key==='leadMin').value,'Tidak tercatat');assert.equal(rows.find(r=>r.key==='lateMinutes').value,'0 menit');
 const fresh=snapshotRules({...old,leadMin:60,leadMax:1440});
 assert.equal(snapshotRuleRows(fresh)[0].rows[0].value,'1 jam sebelum jadwal');
});
