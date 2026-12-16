import test from 'node:test';
import assert from 'node:assert/strict';
import {periodDate,rentPeriods,overlaps,invoiceTotal,balance,applyPayment,depositBalance,leaseOccupants} from '../src/domain/rent.mjs';
test('monthly dates clamp without permanent day drift and yearly dates handle leap day',()=>{
 assert.equal(periodDate('2026-01-31','monthly',1),'2026-02-28');
 assert.equal(periodDate('2026-01-31','monthly',2),'2026-03-31');
 assert.equal(periodDate('2024-02-29','yearly',1),'2025-02-28');
 assert.equal(periodDate('2024-02-29','yearly',4),'2028-02-29');
 assert.throws(()=>periodDate('2026-02-30','monthly',0));
});
test('period generator has stable keys, no future or post-termination bill',()=>{
 const lease={start:'2026-01-31',end:'2026-03-31',cycle:'monthly',rent:500000};
 const result=rentPeriods(lease,'2026-12-31');
 assert.deepEqual(result,[{period:0,dueOn:'2026-01-31',endsOn:'2026-02-28',amount:500000},{period:1,dueOn:'2026-02-28',endsOn:'2026-03-31',amount:500000}]);
 assert.deepEqual(rentPeriods(lease,'2026-01-30'),[]);
 assert.deepEqual(rentPeriods(lease,'2026-12-31'),result);
});
test('room occupancy periods are half-open and open-ended leases block overlap',()=>{
 const a={start:'2026-01-01',end:'2026-02-01'};
 assert.equal(overlaps(a,{start:'2026-02-01',end:null}),false);
 assert.equal(overlaps(a,{start:'2026-01-31',end:null}),true);
 assert.equal(overlaps({start:'2026-01-01',end:null},{start:'2027-01-01',end:null}),true);
 assert.throws(()=>overlaps(a,{start:'2026-01-03',end:'2026-01-02'}));
});
test('invoice includes explicit charges; partial payments and deposits are separate',()=>{
 assert.equal(invoiceTotal(500000,[{kind:'water',amount:25000},{kind:'electricity',amount:100000}]),625000);
 assert.equal(balance(625000,100000),525000);
 assert.deepEqual(applyPayment(625000,100000,500000),{paid:600000,remaining:25000});
 assert.throws(()=>applyPayment(625000,600000,25001));
 assert.equal(depositBalance(200000,50000),150000);
 assert.throws(()=>depositBalance(200000,200001));
 assert.throws(()=>invoiceTotal(1,[{kind:'unknown',amount:1}]));
});

test('partial final period must be explicitly reviewed rather than billed at full rent',()=>{
 const lease={start:'2026-01-31',end:'2026-03-15',cycle:'monthly',rent:500000};
 assert.deepEqual(rentPeriods(lease,'2026-02-01'),[{period:0,dueOn:'2026-01-31',endsOn:'2026-02-28',amount:500000}]);
 assert.throws(()=>rentPeriods(lease,'2026-02-28'),/PARTIAL_PERIOD_REQUIRES_REVIEW/);
});
test('one responsible person must be a unique member of the lease',()=>{
 const first='11111111-1111-4111-8111-111111111111',second='22222222-2222-4222-8222-222222222222';
 assert.deepEqual(leaseOccupants([second,first],first),{occupantIds:[first,second],responsibleId:first});
 assert.throws(()=>leaseOccupants([first,first],first));
 assert.throws(()=>leaseOccupants([first],second));
 assert.throws(()=>leaseOccupants([],first));
});
