import test from 'node:test';
import assert from 'node:assert/strict';
import {codeAt,matchingCounter,encodeBase32,newSecret,sealSecret,openSecret,newRecoveryCodes,recoveryDigest,enrollmentUri,compactEnrollmentUri} from '../../src/modules/auth/totp-crypto.mjs';
import {qrMatrix} from '../../src/modules/transparency/qr.ts';
const secret=Buffer.from('12345678901234567890');
const master='test-only-'+ 'a'.repeat(64);
test('RFC 6238 SHA1 vectors truncated to six digits',()=>{
 for(const [seconds,expected] of [[59,'287082'],[1111111109,'081804'],[1111111111,'050471'],[1234567890,'005924'],[2000000000,'279037'],[20000000000,'353130']] as const){
  assert.equal(codeAt(secret,Math.floor(seconds/30)),expected);
 }
});
test('clock window, input bounds and replay rejection',()=>{
 const now=1700000000000,counter=Math.floor(now/30000),code=codeAt(secret,counter);
 assert.equal(matchingCounter(secret,code,now),counter);
 assert.equal(matchingCounter(secret,code,now,counter),null);
 assert.equal(matchingCounter(secret,codeAt(secret,counter-1),now),counter-1);
 assert.equal(matchingCounter(secret,codeAt(secret,counter+1),now),counter+1);
 assert.equal(matchingCounter(secret,codeAt(secret,counter+3),now),null);
 for(const value of [null,123456,'12345','1234567',' 123456','１２３４５６'])assert.equal(matchingCounter(secret,value,now),null);
});
test('encryption binds the product and account, rejects tampering',()=>{
 const sealed=sealSecret(secret,master,'booking','a');
 assert.deepEqual(openSecret(sealed,master,'booking','a'),secret);
 assert.notEqual(sealed,sealSecret(secret,master,'booking','a'));
 assert.throws(()=>openSecret(sealed,master,'booking','b'));
 assert.throws(()=>openSecret(sealed,master,'cash','a'));
 assert.throws(()=>openSecret(sealed,'different'.repeat(10),'booking','a'));
 const fields=sealed.split('.');fields[2]=Buffer.alloc(20).toString('base64url');
 assert.throws(()=>openSecret(fields.join('.'),master,'booking','a'));
 assert.throws(()=>sealSecret(secret,'','booking','a'));
});
test('random enrollment and recovery codes',()=>{
 assert.equal(encodeBase32(secret),'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
 assert.equal(newSecret().length,20);
 const codes=newRecoveryCodes();assert.equal(new Set(codes).size,10);
 const digest=recoveryDigest(codes[0],master,'booking','a');
 assert.ok(digest);
 assert.match(digest,/^[0-9a-f]{64}$/);
 assert.notEqual(digest,recoveryDigest(codes[0],master,'booking','b'));
 assert.equal(digest,recoveryDigest(codes[0].toUpperCase(),master,'booking','a'));
 assert.equal(recoveryDigest('123456',master,'booking','a'),null);
 assert.match(enrollmentUri(secret,'Mumix Cash','admin@example.invalid'),/^otpauth:\/\/totp\//);
});

test('compact enrollment URI fits the local QR generator and preserves the factor',()=>{
 const uri=compactEnrollmentUri(secret,'Mumix Cash','aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
 const parsed=new URL(uri);
 assert.equal(parsed.searchParams.get('secret'),encodeBase32(secret));
 assert.equal(parsed.searchParams.get('issuer'),'Mumix Cash');
 assert.equal(qrMatrix(uri).length,57);
});
