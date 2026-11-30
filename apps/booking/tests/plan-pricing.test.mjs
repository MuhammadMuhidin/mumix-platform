import test from 'node:test';
import assert from 'node:assert/strict';
import {savingsTenths,monthlyEquivalent} from '../src/domain/plan-pricing.mjs';
test('pricing exact integer and no misleading 100 percent',()=>{
 assert.equal(savingsTenths('427200','534000'),200);
 assert.equal(savingsTenths('694200','1068000'),350);
 assert.equal(savingsTenths('1','1000000000000'),999);
 assert.equal(savingsTenths('0','10'),1000);
 assert.equal(savingsTenths('89000',null),null);
 assert.equal(savingsTenths('89000','89000'),null);
});
test('monthly equivalent aligns with Order',()=>{
 assert.equal(monthlyEquivalent('427200',180),71200n);
 assert.equal(monthlyEquivalent('694200',365),57850n);
 assert.equal(monthlyEquivalent('89000',30),null);
});
