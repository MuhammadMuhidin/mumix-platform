import test from 'node:test';
import assert from 'node:assert/strict';
import {shiftWindow,attendance,verifyLocation,issueQr,verifyQr,recordEvent} from '../src/domain/attendance.mjs';
const now=Date.parse('2026-12-16T00:00:00Z'),secret=Buffer.alloc(32,7),tenant='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
test('overnight shift uses local timezone and explicit next-day end',()=>{
 const w=shiftWindow('2026-12-16','Asia/Jakarta',1320,1800);
 assert.equal(new Date(w.start).toISOString(),'2026-12-16T15:00:00.000Z');
 assert.equal(new Date(w.end).toISOString(),'2026-12-16T23:00:00.000Z');
 assert.equal(shiftWindow('2026-12-16','Asia/Makassar',480,960).start,now);
 assert.throws(()=>shiftWindow('2026-02-30','Asia/Jakarta',480,960));
 assert.throws(()=>shiftWindow('2026-12-16','Asia/Jakarta',1320,360));
});
test('late, worked and overtime durations follow the stored shift',()=>{
 const w=shiftWindow('2026-12-16','Asia/Jakarta',480,960);
 assert.deepEqual(attendance(w,w.start+60001,w.end+600000),{lateMinutes:2,workedMinutes:488,overtimeMinutes:10});
 assert.deepEqual(attendance(w,w.start,w.end-60000),{lateMinutes:0,workedMinutes:479,overtimeMinutes:0});
 assert.equal(attendance(w,w.start,null).workedMinutes,null);
 assert.throws(()=>attendance(w,w.start,w.start-1));
 assert.equal(attendance(w,w.end+60000,w.end+180000).overtimeMinutes,2);
});
test('location accuracy, age and uncertainty are enforced',()=>{
 const site={lat:-6.2,lon:106.8,radiusMeters:100},fix={lat:-6.2,lon:106.8,accuracy:20,capturedAt:now};
 assert.equal(verifyLocation(site,fix,now),true);
 for(const patch of [{lat:-6.201},{accuracy:101},{accuracy:0},{capturedAt:now-30001},{capturedAt:now+1},{lon:NaN}])assert.equal(verifyLocation(site,{...fix,...patch},now),false);
});
test('signed QR expires and cannot cross tenant or be forged',()=>{
 const qr=issueQr(secret,tenant,now);
 assert.equal(verifyQr(secret,tenant,qr,now+29999),true);
 assert.equal(verifyQr(secret,tenant,qr,now+30000),false);
 assert.equal(verifyQr(secret,other,qr,now),false);
 assert.equal(verifyQr(secret,tenant,qr.slice(0,-1)+(qr.endsWith('0')?'1':'0'),now),false);
 assert.equal(verifyQr(Buffer.alloc(32,8),tenant,qr,now),false);
 assert.throws(()=>issueQr(Buffer.alloc(8),tenant,now));
});

test('attendance event order and approved absence are enforced',()=>{
 const window=shiftWindow('2026-12-16','Asia/Jakarta',480,960),empty={window,checkIn:null,checkOut:null,approvedAbsence:false};
 const first=recordEvent(empty,'in',window.start);
 assert.equal(first.checkIn,window.start);assert.equal(first.checkOut,null);
 const last=recordEvent({...empty,...first},'out',window.end);
 assert.equal(last.workedMinutes,480);
 assert.throws(()=>recordEvent(empty,'out',window.start));
 assert.throws(()=>recordEvent({...empty,...first},'in',window.start));
 assert.throws(()=>recordEvent({...empty,...last},'out',window.end));
 assert.throws(()=>recordEvent({...empty,approvedAbsence:true},'in',window.start));
 assert.throws(()=>recordEvent(empty,'in',window.end));
});
