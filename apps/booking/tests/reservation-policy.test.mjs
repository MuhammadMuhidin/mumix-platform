import test from 'node:test';
import assert from 'node:assert/strict';
import {policyView,reservationTerms,ledgerDocumentKind,rescheduleAllowed} from '../src/domain/reservation-policy.mjs';
import {cancellationRefund,refundProgress} from '../src/domain/refund.mjs';
import {cancellationActions} from '../src/domain/private-status.mjs';
test('legacy policies and explicit restrictions',()=>{const policy={refundRules:[{minMinutes:60,percent:50}],reschedule:{enabled:true,maxChanges:2,cutoffMinutes:60}};assert.equal(policyView(policy).cancellationEnabled,true);const blocked={...policy,cancellationEnabled:false,refundEnabled:false,reschedule:{...policy.reschedule,enabled:false}};assert.deepEqual(reservationTerms(blocked,12500).slice(0,3).map(r=>r[2]),[true,true,true]);assert.equal(reservationTerms(blocked,0).length,2);assert.equal(cancellationActions({status:'confirmed',...blocked}).canCancel,false);assert.equal(cancellationActions({status:'confirmed',policy:blocked},{operator:true}).canCancel,true);assert.equal(rescheduleAllowed({reschedule:{enabled:true,maxChanges:0}}),false);assert.equal(cancellationRefund(blocked,7200000,0,12500),0);assert.equal(cancellationRefund(policy,7200000,0,12500),6250);assert.equal(cancellationRefund(policy,7200000,7000000,12500),0);});
test('additional receipt and refund progress',()=>{assert.equal(ledgerDocumentKind({kind:'receipt',evidence_id:'extra'}),'additional');assert.equal(ledgerDocumentKind({kind:'receipt',additional:false}),'receipt');assert.equal(ledgerDocumentKind({kind:'refund',evidence_id:'refund'}),'refund');assert.deepEqual(refundProgress([{state:'due',amount:'6250'},{state:'paid',amount:'1000'}]),{due:6250,paid:1000});});

test('compact terms retain refund thresholds, no-show basis, and free booking rules',()=>{
 const policy={refundRules:[{minMinutes:360,percent:50},{minMinutes:1440,percent:100}],reschedule:{enabled:true,maxChanges:2,cutoffMinutes:1440},noShowRefundPercent:25};
 const rows=Object.fromEntries(reservationTerms(policy,12500).map(([label,value])=>[label,value]));
 assert.match(rows['Ubah jadwal'],/2 kali; paling lambat 1 hari sebelum jadwal/);
 assert.equal(rows['Pengembalian dana'],'≥ 1 hari sebelum jadwal: 100%; ≥ 6 jam sebelum jadwal: 50%; kurang dari 6 jam sebelum jadwal: 0%.');
 assert.match(rows['Tidak hadir'],/25% dari dana bersih terverifikasi/);
 const zero=reservationTerms({...policy,refundRules:[{minMinutes:0,percent:50}]},12500);
 assert.match(zero[2][1],/Tanpa batas minimum waktu: 50%/);
 assert.doesNotMatch(zero[2][1],/kurang dari/);
 assert.equal(reservationTerms(policy,0).length,2);
 assert.match(reservationTerms({...policy,cancellationEnabled:false},12500)[2][1],/Tidak ada pengembalian jika pengunjung membatalkan/);
});
