import test from 'node:test';
import assert from 'node:assert/strict';
import {profile} from '../src/domain/config.mjs';
import {profileDefaults,scheduleFromForm,scheduleToForm,profileValidationMessage,timeToMinute} from '../src/domain/profile-form.mjs';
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
test('invalid times and duration longer than 24 hours are rejected',()=>{
 for(const row of [{day:1,start:'17:00',end:'09:00',nextDay:false},{day:1,start:'09:00',end:'17:00',nextDay:true},{day:1,start:'25:00',end:'17:00',nextDay:false}]){
  const parsed=profile.safeParse({...base,schedule:scheduleFromForm([row])});
  assert.equal(parsed.success,false);
  assert.match(profileValidationMessage(parsed.error.issues[0]),/jam operasional/);
 }
});
test('booking lead time bounds remain enforced',()=>{
 const parsed=profile.safeParse({...base,schedule:[{day:1,start:540,end:1020}],leadMin:60,leadMax:30});
 assert.equal(parsed.success,false);
 assert.match(profileValidationMessage(parsed.error.issues[0]),/maksimal/);
});

test('time parser accepts valid HH:mm and rejects malformed or out-of-range time',()=>{
 for(const [time,minute] of [['00:00',0],['01:05',65],['09:00',540],['17:00',1020],['23:59',1439]])assert.equal(timeToMinute(time),minute,time);
 for(const time of ['24:00','12:60','9:00','09:0','','ab:cd','09:00:00'])assert.ok(Number.isNaN(timeToMinute(time)),time);
});
test('normal, overnight, midnight and full day periods validate; incorrect next-day settings do not',()=>{
 const cases=[
  ['09:00','17:00',false,480,true],
  ['22:00','02:00',true,240,true],
  ['09:00','00:00',true,900,true],
  ['00:00','00:00',true,1440,true],
  ['09:00','09:00',true,1440,true],
  ['09:00','09:00',false,0,false],
  ['22:00','02:00',false,-1200,false],
  ['09:00','17:00',true,1920,false]
 ];
 for(const [start,end,nextDay,duration,valid] of cases){
  const schedule=scheduleFromForm([{day:1,start,end,nextDay}]);
  assert.equal(schedule[0].end-schedule[0].start,duration);
  assert.equal(profile.safeParse({...base,schedule}).success,valid,start+'–'+end+' '+nextDay);
 }
});
