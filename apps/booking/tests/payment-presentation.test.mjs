import test from 'node:test';
import assert from 'node:assert/strict';
import {paymentPresentation} from '../src/domain/payment-presentation.mjs';

test('payment presentation contains only the original payment policy for every booking status',()=>{
 for(const status of ['held','proof_pending','correction','approval_pending','confirmed','checked_in','expired','cancelled','rejected','no_show','completed']){
  for(const paymentMode of ['onsite','deposit','prepaid']){
   assert.equal(Object.hasOwn(paymentPresentation({status,paymentMode,total:100000}),'reconciliation'),false);
   assert.deepEqual(paymentPresentation({status,paymentMode,total:0}),{label:'Gratis',settlement:null});
  }
 }
});
test('payment labels and settlement distinguish original policies',()=>{
 assert.deepEqual(paymentPresentation({status:'confirmed',paymentMode:'onsite',total:100000,policy:{settleBefore:'checkin'}}),{label:'Bayar di tempat',settlement:'Lunas sebelum check-in'});
 assert.equal(paymentPresentation({status:'confirmed',paymentMode:'deposit',total:100000,policy:{settleBefore:'complete'}}).settlement,'Lunas sebelum selesai');
 assert.equal(paymentPresentation({status:'confirmed',paymentMode:'prepaid',total:100000}).label,'Lunas di muka');
 assert.equal(paymentPresentation({status:'confirmed',total:100000}).label,'Tidak diketahui');
});
