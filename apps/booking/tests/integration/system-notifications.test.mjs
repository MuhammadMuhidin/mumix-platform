import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const url=process.env.BOOKING_TEST_DATABASE_URL;
if(process.env.BOOKING_TEST_ONLY!=='1'||!url||!/^booking_test_[a-z0-9_]+$/.test(new URL(url).pathname.slice(1)))throw new Error('Disposable booking test database required');

test('runtime grants, transactional outbox and renewal cancellation',async()=>{
  const client=new pg.Client({connectionString:url});
  await client.connect();
  const tenant=randomUUID(),account=randomUUID(),entity=randomUUID();
  const kinds=async()=> (await client.query("SELECT kind,status,deadline FROM notification_outbox WHERE scope_id IN ($1,$2)",[tenant,account])).rows;
  try{
    await client.query('BEGIN');
    await client.query("INSERT INTO tenants(id,name) VALUES($1,'Notification fixture')",[tenant]);
    await client.query("INSERT INTO accounts(id,tenant_id,role,username,password_hash) VALUES($1,$2,'owner',$3,'fixture')",[account,tenant,account+'@example.test']);
    await client.query('SAVEPOINT before_activation');
    await client.query("UPDATE tenants SET expires_at=now()+interval '30 days' WHERE id=$1",[tenant]);
    assert.equal((await kinds()).filter(x=>x.kind==='subscription.activated').length,1);
    await client.query('ROLLBACK TO SAVEPOINT before_activation');
    assert.equal((await kinds()).length,0);
    const {rows:[prior]}=await client.query("UPDATE tenants SET expires_at=now()+interval '30 days' WHERE id=$1 RETURNING expires_at",[tenant]);
    assert.equal((await kinds()).filter(x=>x.kind.startsWith('subscription.reminder-')).length,2);
    await client.query("UPDATE tenants SET expires_at=expires_at+interval '30 days' WHERE id=$1",[tenant]);
    assert.equal((await kinds()).filter(x=>+x.deadline===+prior.expires_at&&x.status==='expired').length,3);
    await client.query("UPDATE tenants SET suspension='blocked' WHERE id=$1",[tenant]);
    await client.query("UPDATE tenants SET suspension='blocked' WHERE id=$1",[tenant]);
    await client.query("UPDATE tenants SET suspension='none' WHERE id=$1",[tenant]);
    assert.equal((await kinds()).filter(x=>x.kind==='account.deactivated').length,1);
    assert.equal((await kinds()).filter(x=>x.kind==='account.reactivated').length,1);
    await client.query("UPDATE accounts SET password_updated_at=clock_timestamp() WHERE id=$1",[account]);
    assert.equal((await kinds()).filter(x=>x.kind==='account.password-updated').length,1);
    for(let i=0;i<2;i++)await client.query("SELECT enqueue_system_notification('booking.created','tenant',$1,$2)",[tenant,entity]);
    assert.equal((await kinds()).filter(x=>x.kind==='booking.created').length,1);
  }finally{await client.query('ROLLBACK');await client.end();}
});
