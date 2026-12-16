import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationWorker } from './notification-worker.mjs';

const key='a'.repeat(64),claim='00000000-0000-4000-8000-000000000001';
const deadline=new Date('2030-02-01T01:00:00Z');
function fixture({kind='subscription.renewed',attempts=1,row={},used=0,available=true,validateJob,product='order',env={}}={}) {
  let depth=0,claims=0;
  const calls=[],finishes=[],messages=[];
  const job={key,claim_id:claim,kind,attempts,deadline};
  const worker=createNotificationWorker({
    product,env,validateJob,createTransport(){throw new Error('No actual SMTP in tests');},
    async transaction(work){depth++;try{return await work({});}finally{depth--;}},
    async query(_tx,sql,values){
      assert.equal(depth,1);
      calls.push(sql);
      if(sql.includes('pg_try_advisory_xact_lock'))return [{acquired:true}];
      if(sql.startsWith('SELECT attempts AS used'))return [{used}];
      if(sql.startsWith('WITH candidate')){claims++;return available?[job]:[];}
      if(sql.startsWith('SELECT r.email'))return [{email:'owner@example.test',enabled:true,deadline,subscription_state:'active',...row}];
      if(sql.startsWith('UPDATE notification_outbox SET status=$3'))finishes.push(values);
      return [];
    },
  });
  const mailer={async send(message){assert.equal(depth,0);messages.push(message);return {status:'accepted'};}};
  return {worker,mailer,calls,finishes,messages,claims:()=>claims};
}

test('notification SMTP happens outside transactions; claims and stable ID are retained',async()=>{
  const f=fixture();
  assert.equal(await f.worker.deliverNext(f.mailer),true);
  assert.equal(f.messages.length,1);
  assert.equal(f.messages[0].messageId,'<notification-'+key+'@mumix.biz.id>');
  assert.deepEqual(f.finishes,[[key,claim,'accepted',0]]);
  const claimSql=f.calls.find(sql=>sql.startsWith('WITH candidate'));
  assert.match(claimSql,/FOR UPDATE SKIP LOCKED/);
  assert.match(claimSql,/lease_until<=now/);
  assert.match(claimSql,/customer_password_outbox/);
  assert.match(claimSql,/customer_email_change_notices/);
  assert.match(claimSql,/priority=0/);
});

test('all active products seed future subscription reminders',async()=>{
  for(const product of ['order','booking','cash']){
    const f=fixture({product,available:false});
    assert.equal(await f.worker.deliverNext(f.mailer),false);
    const seed=f.calls.filter(sql=>sql.startsWith('SELECT schedule_subscription_notifications'));
    assert.equal(seed.length,1,product);
    assert.match(seed[0],/subscription_state='active'/);
  }
});

test('temporary SMTP failure is retried with bounded delays; permanent and exhausted failures stop',async()=>{
  for(const [attempts,error,status,delay] of [
    [1,{responseCode:451},'queued',60000],
    [2,{responseCode:451},'queued',300000],
    [3,{responseCode:451},'queued',900000],
    [4,{responseCode:451},'failed',0],
    [1,{responseCode:550},'failed',0],
  ]){
    const f=fixture({attempts});
    await f.worker.deliverNext({async send(){throw error;}});
    assert.deepEqual(f.finishes,[[key,claim,status,delay]]);
  }
});

test('renewal, revoked subscription, bad addresses and stale service events suppress delivery',async()=>{
  for(const options of [
    {kind:'subscription.reminder-7',row:{deadline:new Date('2030-03-01T01:00:00Z')}},
    {kind:'subscription.reminder-1',row:{subscription_state:'revoked'}},
    {row:{email:'legacy-owner'}},
    {row:{enabled:false}},
    {validateJob:async()=>false},
  ]){
    const f=fixture(options);
    await f.worker.deliverNext(f.mailer);
    assert.equal(f.messages.length,0);
    assert.deepEqual(f.finishes,[[key,claim,'expired',0]]);
  }
});

test('deactivation can notify a disabled account and does not notify an already restored account',async()=>{
  for(const enabled of [false,true]){
    const f=fixture({kind:'account.deactivated',row:{enabled}});
    await f.worker.deliverNext(f.mailer);
    assert.equal(f.messages.length,enabled?0:1);
    assert.equal(f.finishes[0][2],enabled?'expired':'accepted');
  }
});

test('relay lookup failures retry without SMTP; exhausted daily budget does not claim',async()=>{
  const f=fixture({validateJob:async()=>{throw new Error('internal transport unavailable');}});
  await f.worker.deliverNext(f.mailer);
  assert.equal(f.messages.length,0);
  assert.deepEqual(f.finishes,[[key,claim,'queued',60000]]);
  const capped=fixture({used:60});
  assert.equal(await capped.worker.deliverNext(capped.mailer),false);
  assert.equal(capped.claims(),0);
  const empty=fixture({available:false});
  assert.equal(await empty.worker.deliverNext(empty.mailer),false);
  assert.equal(empty.messages.length,0);
});

test('stop drains the current worker and repeated calls cannot stop a later worker', async () => {
  const { worker } = fixture({ env: { SMTP_HOST: 'smtp.example.test' } });
  const stop = worker.startWorker();
  const draining = stop();
  assert.equal(stop(), draining);
  assert.throws(() => worker.startWorker(), /NOTIFICATION_WORKER_ALREADY_STARTED/);
  await draining;

  const stopNext = worker.startWorker();
  try {
    await stop();
    assert.throws(() => worker.startWorker(), /NOTIFICATION_WORKER_ALREADY_STARTED/);
  } finally {
    await stopNext();
  }
});
