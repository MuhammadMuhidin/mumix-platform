import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOperationalSignup} from './signup.mjs';

test('operational signup stays unavailable while the product switch is off',async()=>{
 const original=process.env.SMTP_OUTBOX_KEY;
 process.env.SMTP_OUTBOX_KEY='b'.repeat(64);
 let checked=false;
 try{
  const fake=()=>({query:async sql=>{
   if(sql.includes('FROM signup_settings')){checked=true;return {rows:[{enabled:false}]};}
   throw Error('unexpected query');
  }});
  const signup=createOperationalSignup({
   product:'kos',
   transaction:async work=>work(fake()),
   hashPassword:async()=>{throw Error('password must not be hashed');},
   createTransport:()=>({close(){},send(){}}),
  });
  const result=await signup.complete({email:'owner@example.com',proof:'a'.repeat(64),password:'123456789012345',name:'Kos contoh'},'untrusted');
  assert.equal(result.status,'unavailable');
  assert.equal(checked,true);
 }finally{
  if(original===undefined)delete process.env.SMTP_OUTBOX_KEY;
  else process.env.SMTP_OUTBOX_KEY=original;
 }
});
