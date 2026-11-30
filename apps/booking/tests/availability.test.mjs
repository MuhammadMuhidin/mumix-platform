import test from 'node:test';import assert from 'node:assert/strict';
import {quote,openRange,normalizePhone,validateAnswers} from '../src/domain/availability.mjs';
const start=Date.parse('2026-11-30T02:00:00Z');
test('cross-rate hourly price and per-person multiplier',()=>{
 const s={price:60000,duration_min:30,duration_max:120,duration_step:30,min_participants:1,max_participants:4,payment_mode:'deposit',config:{pricing:'hour',perParticipant:true,rates:[{day:1,start:570,end:600,amount:120000}],depositKind:'percent',depositValue:50}};
 assert.deepEqual(quote(s,start,start+3600000,2,'Asia/Jakarta'),{total:180000,upfront:90000});
});
test('overnight central schedule and half-open end',()=>{
 const start=Date.parse('2026-11-30T16:00:00Z');
 const p=[{day:1,start:1380,end:1560}];
 assert.equal(openRange(start,start+3*3600000,'Asia/Jakarta',p),true);
 assert.equal(openRange(start,start+3*3600000+60000,'Asia/Jakarta',p),false);
});
test('reject malformed or unrecognized fields',()=>{
 assert.throws(()=>validateAnswers([{key:'size',type:'choice',options:['A'],required:true}],{size:'B'}));
 assert.equal(normalizePhone('0812-3456-7890'),'+6281234567890');
});
