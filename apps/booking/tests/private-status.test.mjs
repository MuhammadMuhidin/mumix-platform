import test from 'node:test';
import assert from 'node:assert/strict';
import {statusInfo,statusSchedule,remainingPayment,proofLabels} from '../src/domain/private-status.mjs';
test('booking states have localized labels and semantic tones',()=>{
 for(const state of ['held','proof_pending','approval_pending','correction','confirmed','checked_in','completed','cancelled','rejected','expired','no_show'])assert.ok(statusInfo(state)[2]);
 assert.equal(statusInfo('approval_pending')[0],'Menunggu persetujuan');
 assert.equal(statusInfo('confirmed')[1],'success');
 assert.equal(proofLabels.rejected,'Ditolak');
});
test('schedule uses business timezone and preserves overnight end date',()=>{
 assert.equal(statusSchedule('2026-12-02T02:00:00Z','2026-12-02T02:30:00Z','Asia/Jakarta').time,'09:00 – 09:30 WIB');
 assert.match(statusSchedule('2026-12-02T16:00:00Z','2026-12-02T18:00:00Z','Asia/Jakarta').time,/3 Desember 2026/);
 assert.match(statusSchedule('2026-12-02T02:00:00Z','2026-12-02T02:30:00Z','Asia/Makassar').time,/WITA/);
});
test('remaining payment never becomes negative',()=>{assert.equal(remainingPayment({total:15000,received:0}),15000);assert.equal(remainingPayment({total:15000,received:20000}),0);});

import {cancellationActions} from '../src/domain/private-status.mjs';
test('pending cancellation hides repeat cancellation and rescheduling actions',()=>{
 const base={status:'confirmed',reschedule:{enabled:true,maxChanges:1},cancellations:[{id:'old',state:'rejected'}]};
 assert.deepEqual(cancellationActions(base),{pending:null,canCancel:true,canChange:true});
 const request={id:'new',state:'pending',reason:'Coba lagi'};
 assert.deepEqual(cancellationActions({...base,cancellations:[...base.cancellations,request]}),{pending:request,canCancel:false,canChange:false});
 for(const status of ['held','proof_pending','approval_pending','correction'])assert.equal(cancellationActions({status,cancellations:[request]}).canCancel,false);
 assert.equal(cancellationActions({...base,status:'cancelled'}).canCancel,false);
});

import {initialPaymentDue} from '../src/domain/private-status.mjs';
test('payment amount is fixed to the remaining initial payment',()=>{assert.equal(initialPaymentDue(12500,0),12500);assert.equal(initialPaymentDue(12500,2500),10000);assert.equal(initialPaymentDue(12500,12500),0);assert.equal(initialPaymentDue(12500,13000),0);});
