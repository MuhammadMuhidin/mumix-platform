import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {db,tenantTask} from '../../src/server/db.mjs';
import {saveShift} from '../../src/server/service.mjs';
const product='absen';
if(process.env.PRODUCT_TEST_ONLY!=='1'||!new RegExp('^'+product+'_test_[a-f0-9]{12}$').test(new URL(process.env.MIGRATION_DATABASE_URL).pathname.slice(1)))throw Error('Disposable fixture required');
const seed=new pg.Client({connectionString:process.env.MIGRATION_DATABASE_URL});await seed.connect();
after(async()=>{await Promise.all([seed.end(),db('control').end(),db('tenant').end()]);});
async function owner(){const id=randomUUID(),account=randomUUID(),token=randomBytes(32).toString('hex');await seed.query("INSERT INTO outlets(id,slug,name,subscription_end) VALUES($1,$2,'Fixture',now()+interval '1 day')",[id,'fixture-'+id]);await seed.query("INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password,email_verified_at) VALUES($1,$2,$3,'fixture','OWNER',false,now())",[account,id,account+'@example.invalid']);await seed.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(token).digest('hex'),account]);return {id,token,account};}
test('database denies cross-tenant access, preserves idempotency and blocks expired writes',async()=>{const a=await owner(),b=await owner();const input={key:randomUUID(),...{"name":"Fixture shift","startMinute":480,"endMinute":1020,"active":true}};const created=await saveShift(a.token,input);assert.equal((await saveShift(a.token,input)).id,created.id);await assert.rejects(saveShift(a.token,{...input,name:'Changed'}),e=>e.status===409);assert.equal(await tenantTask(b.token,{},async c=>(await c.query('SELECT id FROM shifts WHERE id=$1',[created.id])).rowCount),0);await assert.rejects(db('control').query('SELECT * FROM shifts'),e=>e.code==='42501');await assert.rejects(saveShift(b.token,{...input,key:randomUUID(),id:created.id}));await seed.query("UPDATE outlets SET subscription_end=now()-interval '1 second' WHERE id=$1",[a.id]);assert.equal(await tenantTask(a.token,{},async c=>(await c.query('SELECT id FROM shifts WHERE id=$1',[created.id])).rowCount),1);await assert.rejects(saveShift(a.token,{...input,key:randomUUID()}),e=>e.status===403);});
