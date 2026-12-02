import test from 'node:test';
import assert from 'node:assert/strict';
import {statusInfo,statusSchedule,remainingPayment,proofLabels,reservationStatusLabels} from '../src/domain/private-status.mjs';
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

import {cancellationActions,rescheduleAvailability} from '../src/domain/private-status.mjs';
test('pending cancellation hides repeat cancellation and rescheduling actions',()=>{
 const base={status:'confirmed',start:new Date(Date.now()+3600000).toISOString(),reschedule:{enabled:true,maxChanges:1},cancellations:[{id:'old',state:'rejected'}]};
 assert.deepEqual(cancellationActions(base),{pending:null,canCancel:true,canChange:true});
 const request={id:'new',state:'pending',reason:'Coba lagi'};
 assert.deepEqual(cancellationActions({...base,cancellations:[...base.cancellations,request]}),{pending:request,canCancel:false,canChange:false});
 for(const status of ['held','proof_pending','approval_pending','correction'])assert.equal(cancellationActions({status,cancellations:[request]}).canCancel,false);
 assert.equal(cancellationActions({...base,status:'cancelled'}).canCancel,false);
});

import {initialPaymentDue} from '../src/domain/private-status.mjs';
test('payment amount is fixed to the remaining initial payment',()=>{assert.equal(initialPaymentDue(12500,0),12500);assert.equal(initialPaymentDue(12500,2500),10000);assert.equal(initialPaymentDue(12500,12500),0);assert.equal(initialPaymentDue(12500,13000),0);});

test('change visibility enforces snapshot, cutoff, approved count, and pending requests',()=>{
 const now=Date.parse('2026-12-02T01:00:00Z'),base={status:'confirmed',start:'2026-12-02T03:00:00Z',reschedule:{enabled:true,maxChanges:2,cutoffMinutes:60}};
 assert.deepEqual(rescheduleAvailability(base,now),{available:true,reason:null,remaining:2,max:2});
 assert.equal(rescheduleAvailability({...base,changes:[{state:'approved'},{state:'rejected'}]},now).remaining,1);
 assert.equal(rescheduleAvailability({...base,changes:[{state:'approved'},{state:'approved'}]},now).reason,'limit');
 assert.equal(rescheduleAvailability({...base,changes:[{state:'pending'}]},now).reason,'pending');
 assert.equal(rescheduleAvailability({...base,cancellations:[{state:'pending'}]},now).reason,'cancellation');
 assert.equal(rescheduleAvailability({...base,reschedule:{...base.reschedule,enabled:false}},now).reason,'disabled');
 assert.equal(rescheduleAvailability(base,now+60*60000).available,true);
 assert.equal(rescheduleAvailability(base,now+61*60000).reason,'cutoff');
 assert.equal(rescheduleAvailability(base,now+120*60000).available,false);
 assert.equal(rescheduleAvailability({...base,status:'completed'},now).available,false);
 assert.equal(cancellationActions(base,{now}).canChange,true);
 assert.equal(cancellationActions(base,{now:now+61*60000}).canChange,false);
});

test('booking-first distinguishes payment, verification, correction and confirmation stages',()=>{
 const expected={held:'Menunggu pembayaran',proof_pending:'Menunggu verifikasi',approval_pending:'Menunggu konfirmasi',correction:'Perbaiki pembayaran'};
 for(const [s,label] of Object.entries(expected)){assert.equal(statusInfo(s,2)[0],label);assert.equal(reservationStatusLabels[s],label);assert.ok(statusInfo(s,2)[2]);}
 assert.equal(statusInfo('held',1)[0],'Menunggu pembayaran');
 assert.equal(statusInfo('approval_pending',1)[0],'Menunggu persetujuan');
 assert.equal(statusInfo('checked_in',2)[0],'Berlangsung');
 assert.equal(statusInfo('checked_in',1)[0],'Hadir');
 assert.equal(statusInfo('completed',2)[0],'Selesai');
});
