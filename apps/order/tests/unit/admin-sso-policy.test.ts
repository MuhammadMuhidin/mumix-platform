import test from "node:test";
import assert from "node:assert/strict";
import {identityClaims} from "../../src/modules/auth/admin-sso.mjs";
const good={iss:"https://auth.mumix.biz.id/realms/mumix-admin",sub:"subject",sid:"session",aud:'mumix-order',amr:['pwd','otp'],mumix_roles:["order-admin"]};
test("Only Order admin identity accepted",()=>{assert.deepEqual(identityClaims(good),{issuer:good.iss,subject:good.sub,sid:good.sid});for(const x of [{...good,mumix_roles:["booking-admin"]},{...good,iss:"https://wrong.invalid"},{...good,sid:null}])assert.throws(()=>identityClaims(x));});

test('requires a verified second factor and the correct authorized party',()=>{
  assert.throws(()=>identityClaims({...good,amr:['pwd']}));
  assert.throws(()=>identityClaims({...good,aud:'another-client'}));
  assert.throws(()=>identityClaims({...good,aud:[good.aud,'another-client']}));
  assert.throws(()=>identityClaims({...good,azp:'another-client'}));
  assert.doesNotThrow(()=>identityClaims({...good,amr:['pwd','recovery_code']}));
});
