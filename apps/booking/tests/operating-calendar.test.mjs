import test from 'node:test';
import assert from 'node:assert/strict';
import {allDayRange,calendarDay,calendarPresentation} from '../src/domain/operating-calendar.mjs';
import {isClosedDate,dateError,timeError,suggestedTimes} from '../src/domain/public-booking-slots.mjs';
const now=Date.parse('2026-12-01T00:00:00Z'),t={timezone:'Asia/Jakarta',leadMin:0,leadMax:10080,schedule:[{day:2,start:540,end:1020},{day:3,start:1320,end:1560}]},s={min:30,max:120,step:30,bufferBefore:0,bufferAfter:0};
const range=allDayRange('2026-12-01',t.timezone),block={resource_id:null,starts_at:range.start,ends_at:range.end};
const partial={resource_id:null,starts_at:'2026-12-01T02:00:00Z',ends_at:'2026-12-01T04:00:00Z'};
const owner={...t,config:{schedule:t.schedule}};
test('all day uses local midnight, not UTC midnight',()=>{
 assert.equal(range.start,'2026-11-30T17:00:00.000Z');assert.equal(range.end,'2026-12-01T17:00:00.000Z');
 assert.equal(allDayRange('2026-12-31','Asia/Jayapura').end,'2026-12-31T15:00:00.000Z');
 assert.throws(()=>allDayRange('2026-02-31',t.timezone));
});
test('calendar separates full, partial, resource-specific and regular closures',()=>{
 assert.equal(calendarDay('2026-12-01',owner,[block]).status,'Diblokir');
 assert.equal(calendarDay('2026-12-01',owner,[partial]).status,'Diblokir sebagian');
 assert.equal(calendarDay('2026-12-01',owner,[{...block,resource_id:'x'}]).status,'Buka');
 assert.equal(calendarDay('2026-12-04',owner,[]).status,'Tutup');
 assert.equal(calendarDay('2026-12-03',owner,[]).windows.length,1);
});
test('public closures exclude blocked slots without exposing individual facilities',()=>{
 assert.equal(isClosedDate('2026-12-01',{...t,closures:[block]}),true);
 assert.equal(isClosedDate('2026-12-01',{...t,closures:[partial]}),false);
 assert.match(dateError('2026-12-01',{...t,closures:[block]},now),/ditutup/);
 assert.match(timeError('2026-12-01','09:00',30,{...t,closures:[partial]},s,now),/diblokir/);
 assert.equal(suggestedTimes('2026-12-01',30,{...t,closures:[partial]},s,now)[0],'11:00');
});

test('monthly calendar marks status without dots and does not hide resource blocks or sessions',()=>{
 assert.equal(calendarPresentation('Buka',[],[]).tone,'open');
 assert.equal(calendarPresentation('Tutup',[],[]).tone,'closed');
 assert.equal(calendarPresentation('Diblokir',[block],[]).tone,'blocked');
 assert.equal(calendarPresentation('Diblokir sebagian',[partial],[]).tone,'partial');
 assert.equal(calendarPresentation('Buka',[{...block,resource_id:'x'}],[]).tone,'partial');
 assert.equal(calendarPresentation('Buka',[],[{id:'s'}]).hasSessions,true);
 assert.deepEqual(calendarPresentation('Buka',[],[],false),{tone:'unknown',hasSessions:false,label:'Status belum lengkap'});
});
