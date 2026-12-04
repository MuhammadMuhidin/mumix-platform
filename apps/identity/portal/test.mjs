import {test} from 'node:test';import assert from 'node:assert/strict';import {permittedProducts} from './policy.mjs';
const c={iss:'https://auth.mumix.biz.id/realms/mumix-admin',sub:'operator',aud:'mumix-portal',amr:['pwd','otp']};
test('only explicit product role yields a fixed link',()=>assert.deepEqual(permittedProducts({...c,mumix_roles:['order-admin','unknown-admin']}).map(p=>p.name),['MUMIX Order']));
test('no permissions means no products',()=>assert.deepEqual(permittedProducts({...c,mumix_roles:[]}),[]));
test('reject incorrect issuer and malformed roles',()=>{assert.throws(()=>permittedProducts({...c,iss:'https://example.com',mumix_roles:['order-admin']}));assert.throws(()=>permittedProducts({...c,mumix_roles:'order-admin'}));});
test('reject password-only and tokens for another client',()=>{
  assert.throws(()=>permittedProducts({...c,amr:['pwd']}));
  assert.throws(()=>permittedProducts({...c,aud:'mumix-order'}));
});

test('portal uses protected dashboards, not shared customer forms or forced fresh login',()=>{
 const links=permittedProducts({...c,mumix_roles:['wedding-admin','cash-admin','order-admin','booking-admin']}).map(p=>p.url);
 assert.deepEqual(links,['https://wedding.mumix.biz.id/admin','https://cash.mumix.biz.id/admin','https://order.mumix.biz.id/admin','https://booking.mumix.biz.id/dashboard?area=admin']);
});
