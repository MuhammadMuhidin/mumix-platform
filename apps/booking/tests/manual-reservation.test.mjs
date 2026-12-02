import test from 'node:test';
import assert from 'node:assert/strict';
import {durationLabel,durationOptions,initialSelection,slotCandidates} from '../src/domain/manual-reservation.mjs';
const now=Date.parse('2026-12-02T01:00:00Z'),tenant={timezone:'Asia/Jakarta',leadMin:0,leadMax:1440,schedule:[{day:3,start:480,end:720}],closures:[]};
const service={id:'s',min:30,max:120,step:30,minParticipants:1,maxParticipants:5,groups:[{key:'room',kind:'exclusive',selection:'auto'}],sessions:[]};
test('duration choices use valid increments and readable labels',()=>{assert.deepEqual(durationOptions(service),[30,60,90,120]);assert.equal(durationLabel(90),'1 jam 30 menit');});
test('manual slots honor hours, date bounds, and custom exact times',()=>{const v=initialSelection(service,'2026-12-02');const slots=slotCandidates(service,tenant,v,now,'08:15');assert.ok(slots.some(x=>x.key==='08:15'));assert.ok(slots.every(x=>Date.parse(x.range.end)<=Date.parse('2026-12-02T05:00:00Z')));assert.equal(slotCandidates(service,tenant,{...v,date:'2026-12-04'},now).length,0);});
test('manual selection waits for required resources and valid participants',()=>{const s={...service,groups:[{key:'room',kind:'exclusive',selection:'manual'}]},v=initialSelection(s,'2026-12-02');assert.equal(slotCandidates(s,tenant,v,now).length,0);assert.ok(slotCandidates(s,tenant,{...v,selected:{room:'r'}},now).length);assert.equal(slotCandidates(s,tenant,{...v,participants:0,selected:{room:'r'}},now).length,0);});
