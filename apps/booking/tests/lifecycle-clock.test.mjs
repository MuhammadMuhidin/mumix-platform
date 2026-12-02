import test from 'node:test';
import assert from 'node:assert/strict';
import {attendanceWindow,operationState} from '../src/domain/lifecycle-clock.mjs';
const start='2026-12-02T07:00:00Z',end='2026-12-02T07:30:00Z',s=Date.parse(start),e=Date.parse(end);
test('late tolerance cannot exceed reservation end',()=>{assert.equal(attendanceWindow(start,end,90,10).lateAt,e);assert.equal(attendanceWindow(start,end,90,10).earlyAt,s-600000);});
test('check-in window and late action boundaries',()=>{const b={status:'confirmed',start,end,lateMinutes:15,earlyMinutes:10};assert.equal(operationState(b,s-600001).canCheckin,false);assert.equal(operationState(b,s-600000).canCheckin,true);assert.equal(operationState(b,s+900000).canNoShow,true);assert.equal(operationState(b,e).canCheckin,false);});
test('ended attended reservation distinguishes unpaid from completed work',()=>{const b={status:'checked_in',start,end,total:100};assert.equal(operationState({...b,net:50},e).label,'Menunggu pelunasan');assert.equal(operationState({...b,net:100},e).label,'Perlu penyelesaian');});
