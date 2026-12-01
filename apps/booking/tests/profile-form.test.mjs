import test from 'node:test';
import assert from 'node:assert/strict';
import {profile} from '../src/domain/config.mjs';
import {profileDefaults,scheduleFromForm,scheduleToForm,profileValidationMessage} from '../src/domain/profile-form.mjs';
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
