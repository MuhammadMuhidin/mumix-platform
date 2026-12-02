import test from 'node:test';
import assert from 'node:assert/strict';
import {exclusiveDateAvailable,calendarDates} from '../src/domain/date-availability.mjs';
import {localStart} from '../src/domain/public-booking-slots.mjs';
import {durationOptions,slotCandidates,initialSelection} from '../src/domain/manual-reservation.mjs';
const date='2026-12-02',tz='Asia/Jakarta',now=localStart(date,'07:00',tz);
const tenant={timezone:tz,leadMin:0,leadMax:10080,schedule:[{day:3,start:480,end:720}],closures:[]};
const service={buffer_before:0,buffer_after:0},r1={id:'a'},r2={id:'b'},r3={id:'c'};
const busy=(...ranges)=>ranges.map(([a,b])=>[localStart(date,a,tz),localStart(date,b,tz)]);
const check=(groups,occupied,selected={},duration=60,s=service)=>exclusiveDateAvailable(date,tenant,s,groups,new Map(Object.entries(occupied)),selected,duration,now);
test('full day is unavailable but partially booked day remains available',()=>{
 assert.equal(check({room:[r1]},{a:busy(['08:00','12:00'])}),false);
 assert.equal(check({room:[r1]},{a:busy(['08:00','11:00'])}),true);
});
test('alternative resources remain selectable; manually selected busy resource does not',()=>{
 const groups={room:[r1,r2]},occupied={a:busy(['08:00','12:00'])};
 assert.equal(check(groups,occupied),true);assert.equal(check(groups,occupied,{room:'a'}),false);
});
test('every required resource group must be free at the same time',()=>{
 assert.equal(check({room:[r1,r2],staff:[r3]},{a:busy(['08:00','10:00']),b:busy(['08:00','10:00']),c:busy(['10:00','12:00'])}),false);
});
test('exact minute custom gaps are preserved and buffers can consume them',()=>{
 const occupied={a:busy(['08:00','09:13'],['10:13','12:00'])};
 assert.equal(check({room:[r1]},occupied),true);
 assert.equal(check({room:[r1]},occupied,{},60,{buffer_before:5,buffer_after:0}),false);
});
test('date boundaries and leap month',()=>{assert.equal(calendarDates('2028-02-01','2028-02-29').length,29);assert.equal(exclusiveDateAvailable('2026-12-03',tenant,service,{room:[r1]},new Map(),{},60,now),false);});
test('shared session remains visible for backend capacity check',()=>{
 const s={id:'s',min:30,max:90,step:30,minParticipants:1,maxParticipants:10,groups:[{key:'room',kind:'shared'}],sessions:[{id:'ss',starts_at:new Date(localStart(date,'09:00',tz)).toISOString(),ends_at:new Date(localStart(date,'10:00',tz)).toISOString(),capacity:2}]};
 assert.deepEqual(durationOptions(s),[30,60,90]);assert.equal(slotCandidates(s,tenant,{...initialSelection(s,date),participants:3},now).length,1);
});

test('private reschedule date excludes unchanged reservation while preserving other valid starts',()=>{
 const previous={start:localStart(date,'09:00',tz),end:localStart(date,'10:00',tz)};
 const onlyOriginal=new Map([['a',busy(['08:00','09:00'],['10:00','12:00'])]]);
 assert.equal(exclusiveDateAvailable(date,tenant,service,{room:[r1]},onlyOriginal,{},60,now),true);
 assert.equal(exclusiveDateAvailable(date,tenant,service,{room:[r1]},onlyOriginal,{},60,now,previous),false);
 assert.equal(exclusiveDateAvailable(date,tenant,service,{room:[r1]},onlyOriginal,{},30,now,previous),true);
 assert.equal(exclusiveDateAvailable(date,tenant,service,{room:[r1]},new Map(),{},60,now,previous),true);
});
