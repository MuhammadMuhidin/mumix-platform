import test from 'node:test';
import assert from 'node:assert/strict';
import {access,canTransition,isTerminal} from '../src/domain/state.mjs';
test('terminal booking cannot be revived',()=>{
 for(const state of ['completed','cancelled','rejected','expired','no_show']) {
  assert.equal(isTerminal(state),true); assert.equal(canTransition(state,'confirmed'),false);
 }
});
test('proof is never expired directly',()=>assert.equal(canTransition('proof_pending','expired'),false));
test('expired permits settlement but not creation or reschedule',()=>{
 const tenant={suspension:'none',expiresAt:'2020-01-01T00:00:00Z',publication:'live'};
 assert.equal(access(tenant,'settle',Date.now()),true);
 for(const a of ['public_book','manual_book','reschedule','configure']) assert.equal(access(tenant,a,Date.now()),false);
});
test('blocked dominates subscription',()=>{
 const tenant={suspension:'blocked',expiresAt:'2099-01-01T00:00:00Z',publication:'live'};
 for(const a of ['read','settle','public_book','manual_book','configure']) assert.equal(access(tenant,a,Date.now()),false);
});
test('pause blocks public only',()=>{
 const tenant={suspension:'none',expiresAt:'2099-01-01T00:00:00Z',publication:'paused'};
 assert.equal(access(tenant,'manual_book',Date.now()),true);
 assert.equal(access(tenant,'public_book',Date.now()),false);
});
