import test from 'node:test';
import assert from 'node:assert/strict';
import {quote,outstanding,payment,assertTransition} from '../src/domain/laundry.mjs';
const at=Date.parse('2026-12-16T00:00:00Z');
const kg={id:'kg',unit:'kg',price:7000,durationMinutes:1440,active:true};
const piece={id:'piece',unit:'piece',price:12000,durationMinutes:2880,active:true};
test('mixed order uses grams, integer rupiah and slowest service deadline',()=>{
 const q=quote([{service:kg,quantity:1750},{service:piece,quantity:2}],at);
 assert.equal(q.total,36250);assert.equal(q.dueAt,at+2880*60000);
 assert.equal(q.lines[0].unitPrice,7000);assert.equal(q.lines[0].amount,12250);
 assert.equal(quote([{service:{...kg,price:1500},quantity:1}],at).total,2);
});
test('invalid quantities, inactive services and overflow fail closed',()=>{
 for(const line of [{service:kg,quantity:0},{service:kg,quantity:1.5},{service:{...piece,active:false},quantity:1},{service:{...piece,price:1e12},quantity:2}])assert.throws(()=>quote([line],at));
 assert.throws(()=>quote([],at));
});
test('payment cannot exceed total and collected requires settled order',()=>{
 assert.equal(outstanding(10000,3000),7000);assert.deepEqual(payment(10000,3000,7000),{received:10000,remaining:0});
 for(const amount of [0,-1,7001,1.5])assert.throws(()=>payment(10000,3000,amount));
 assert.throws(()=>assertTransition('ready','collected',10000,9999),/UNPAID/);
 assert.doesNotThrow(()=>assertTransition('ready','collected',10000,10000));
 assert.doesNotThrow(()=>assertTransition('ready','collected',0,0));
});
test('state cannot be skipped or reopened',()=>{
 assert.doesNotThrow(()=>assertTransition('received','processing',5000,0));
 assert.doesNotThrow(()=>assertTransition('processing','ready',5000,0));
 for(const [from,to] of [['received','ready'],['collected','ready'],['ready','processing'],['__proto__','collected']])assert.throws(()=>assertTransition(from,to,5000,5000));
});
