import test from 'node:test';
import assert from 'node:assert/strict';
import {identityClaims} from '../src/server/admin-sso.mjs';
const good={iss:'https://auth.mumix.biz.id/realms/mumix-admin',sub:'subject',sid:'session',mumix_roles:['booking-admin']};
test('OIDC claims must be scoped to Booking admin',()=>{assert.deepEqual(identityClaims(good),{issuer:good.iss,subject:good.sub,sid:good.sid});for(const x of [{...good,iss:'https://wrong.invalid'},{...good,mumix_roles:['cash-admin']},{...good,sid:null},{...good,sub:''}])assert.throws(()=>identityClaims(x));});
