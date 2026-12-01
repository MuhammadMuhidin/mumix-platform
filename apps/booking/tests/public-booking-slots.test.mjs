import test from 'node:test';
import assert from 'node:assert/strict';
import {localDate,addDate,fitsOperatingHours,suggestedTimes} from '../src/domain/public-booking-slots.mjs';
const now=Date.parse('2026-12-01T00:00:00Z'),tenant={timezone:'Asia/Jakarta',leadMin:0,leadMax:10080,schedule:[{day:2,start:540,end:1020},{day:3,start:1320,end:1560}]},service={min:30,max:120,step:30,bufferBefore:0,bufferAfter:0};
test('slots stay inside operational hours and honor duration and buffers',()=>{
 assert.equal(fitsOperatingHours('2026-12-01','09:00',30,tenant,service,now),true);
 assert.equal(fitsOperatingHours('2026-12-01','16:45',30,tenant,service,now),false);
 assert.equal(fitsOperatingHours('2026-12-01','09:00',30,tenant,{...service,bufferBefore:15},now),false);
 assert.equal(suggestedTimes('2026-12-01',30,tenant,service,now).at(-1),'16:30');
});
test('overnight schedules and date boundaries',()=>{
 assert.equal(fitsOperatingHours('2026-12-03','01:00',30,tenant,service,now),true);
 assert.equal(fitsOperatingHours('2026-12-03','02:00',30,tenant,service,now),false);
 assert.equal(localDate(Date.parse('2026-12-01T17:00:00Z'),'Asia/Jakarta'),'2026-12-02');
 assert.equal(addDate('2026-12-31',1),'2027-01-01');
});
test('lead time prevents past or too distant candidates',()=>{
 assert.equal(fitsOperatingHours('2026-12-01','09:00',30,{...tenant,leadMin:180},service,now),false);
 assert.equal(fitsOperatingHours('2026-12-01','09:00',30,{...tenant,leadMax:60},service,now),false);
});
