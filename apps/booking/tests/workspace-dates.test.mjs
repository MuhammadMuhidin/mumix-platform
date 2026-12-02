import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarWeek,overlapsDay,calendarRange} from '../src/domain/workspace-dates.mjs';
test('calendar week starts Monday and crosses year boundary',()=>{
 assert.deepEqual(calendarWeek('2027-01-01'),['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
});
test('calendar includes overnight intervals in both local days and excludes exclusive end',()=>{
 const start='2026-12-01T15:00:00Z',end='2026-12-01T19:00:00Z';
 assert.equal(overlapsDay(start,end,'2026-12-01','Asia/Jakarta'),true);
 assert.equal(overlapsDay(start,end,'2026-12-02','Asia/Jakarta'),true);
 assert.equal(overlapsDay(start,'2026-12-01T17:00:00Z','2026-12-02','Asia/Jakarta'),false);
 assert.equal(overlapsDay('2026-12-01T15:00:00Z','2026-12-01T16:00:00Z','2026-12-02','Asia/Jayapura'),true);
});

test('calendar month uses local midnight at both month boundaries',()=>{
 assert.deepEqual(calendarRange('2026-12-02','Asia/Jakarta','month'),{from:'2026-11-30T17:00:00.000Z',to:'2026-12-31T17:00:00.000Z'});
 assert.deepEqual(calendarRange('2028-02-29','Asia/Jayapura','month'),{from:'2028-01-31T15:00:00.000Z',to:'2028-02-29T15:00:00.000Z'});
 assert.deepEqual(calendarRange('2027-01-01','Asia/Makassar'),{from:'2026-12-27T16:00:00.000Z',to:'2027-01-03T16:00:00.000Z'});
});
