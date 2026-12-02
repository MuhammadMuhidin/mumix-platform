import test from 'node:test';
import assert from 'node:assert/strict';
import {paymentPresentation} from '../src/domain/payment-presentation.mjs';

test('terminal bookings expose late receipts according to original payment mode and amount',()=>{
 for(const status of ['expired','cancelled','rejected','no_show','completed']){
  for(const paymentMode of ['deposit','prepaid'])assert.equal(paymentPresentation({status,paymentMode,total:100000}).reconciliation,'primary');
  assert.equal(paymentPresentation({status,paymentMode:'onsite',total:100000}).reconciliation,'exception');
  for(const paymentMode of ['onsite','deposit','prepaid'])assert.deepEqual(paymentPresentation({status,paymentMode,total:0}),{label:'Gratis',settlement:null,reconciliation:'exception'});
  assert.equal(paymentPresentation({status,total:100000}).reconciliation,'exception');
 }
});
test('active bookings never expose terminal reconciliation',()=>{
 for(const status of ['held','proof_pending','correction','approval_pending','confirmed','checked_in','unknown'])
  for(const paymentMode of ['onsite','deposit','prepaid'])assert.equal(paymentPresentation({status,paymentMode,total:100000}).reconciliation,'none');
});
test('payment labels and settlement distinguish original policies',()=>{
 assert.deepEqual(paymentPresentation({status:'confirmed',paymentMode:'onsite',total:100000,policy:{settleBefore:'checkin'}}),{label:'Bayar di tempat',settlement:'Lunas sebelum check-in',reconciliation:'none'});
 assert.equal(paymentPresentation({status:'confirmed',paymentMode:'deposit',total:100000,policy:{settleBefore:'complete'}}).settlement,'Lunas sebelum selesai');
 assert.equal(paymentPresentation({status:'confirmed',paymentMode:'prepaid',total:100000}).label,'Lunas di muka');
 assert.equal(paymentPresentation({status:'confirmed',total:100000}).label,'Tidak diketahui');
});
