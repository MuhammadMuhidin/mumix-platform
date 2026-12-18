import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {saveProfile} from '../../src/server/profile.mjs';
import {db,runtimeRoleReady,tenantTask} from '../../src/server/db.mjs';
import {saveShift,saveSite,assignShift,qr,check,requestAbsence,requestCorrection,decide} from '../../src/server/service.mjs';
const product='absen';
if(process.env.PRODUCT_TEST_ONLY!=='1'||!new RegExp('^'+product+'_test_[a-f0-9]{12}$').test(new URL(process.env.MIGRATION_DATABASE_URL).pathname.slice(1)))throw Error('Disposable fixture required');
const seed=new pg.Client({connectionString:process.env.MIGRATION_DATABASE_URL});await seed.connect();
after(async()=>{await Promise.all([seed.end(),db('control').end(),db('tenant').end()]);});
async function owner(){const id=randomUUID(),account=randomUUID(),token=randomBytes(32).toString('hex');await seed.query("INSERT INTO outlets(id,slug,name,subscription_end) VALUES($1,$2,'Fixture',now()+interval '1 day')",[id,'fixture-'+id]);await seed.query("INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password,email_verified_at) VALUES($1,$2,$3,'fixture','OWNER',false,now())",[account,id,account+'@example.invalid']);await seed.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(token).digest('hex'),account]);return {id,token,account};}
test('database denies cross-tenant access, preserves idempotency and blocks expired writes',async()=>{const a=await owner(),b=await owner();const input={key:randomUUID(),...{"name":"Fixture shift","startMinute":480,"endMinute":1020,"active":true}};const created=await saveShift(a.token,input);assert.equal((await saveShift(a.token,input)).id,created.id);await assert.rejects(saveShift(a.token,{...input,name:'Changed'}),e=>e.status===409);assert.equal(await tenantTask(b.token,{},async c=>(await c.query('SELECT id FROM shifts WHERE id=$1',[created.id])).rowCount),0);await assert.rejects(db('control').query('SELECT * FROM shifts'),e=>e.code==='42501');await assert.rejects(saveShift(b.token,{...input,key:randomUUID(),id:created.id}));await seed.query("UPDATE outlets SET subscription_end=now()-interval '1 second' WHERE id=$1",[a.id]);assert.equal(await tenantTask(a.token,{},async c=>(await c.query('SELECT id FROM shifts WHERE id=$1',[created.id])).rowCount),1);await assert.rejects(saveShift(a.token,{...input,key:randomUUID()}),e=>e.status===403);});

test('owner profile is scoped, validated and immutable after expiry',async()=>{const a=await owner(),b=await owner();const input={key:randomUUID(),name:'Profil baru',address:'Alamat contoh',contact:'628123456789',timezone:'Asia/Makassar'};assert.equal((await saveProfile(a.token,input)).id,a.id);assert.equal((await saveProfile(a.token,input)).id,a.id);const actual=await tenantTask(b.token,{},async c=>(await c.query('SELECT id,name FROM outlets ORDER BY id')).rows);assert.deepEqual(actual,[{id:b.id,name:'Fixture'}]);await assert.rejects(saveProfile(a.token,{...input,key:randomUUID(),contact:'invalid'}),e=>e.status===400);await seed.query("UPDATE outlets SET subscription_end=now()-interval '1 second' WHERE id=$1",[a.id]);await assert.rejects(saveProfile(a.token,{...input,key:randomUUID()}),e=>e.status===403);});

import {readModel} from '../../src/server/read.mjs';
async function employee(a){const account=randomUUID(),token=randomBytes(32).toString('hex');await seed.query("INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password,email_verified_at,display_name) VALUES($1,$2,$3,'fixture','EMPLOYEE',false,now(),'Fixture employee')",[account,a.id,account+'@example.invalid']);await seed.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(token).digest('hex'),account]);return {account,token};}
test('Absen employee scope, QR/location, check-in/out and owner approval',async()=>{
 const a=await owner(),first=await employee(a),other=await employee(a),k=()=>randomUUID();
 await saveSite(a.token,{key:k(),lat:-6.2,lon:106.8,radiusMeters:100});
 const shift=await saveShift(a.token,{key:k(),name:'All day',startMinute:0,endMinute:1440,active:true});
 const {today}=(await seed.query("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date::text AS today")).rows[0];
 const assignment=await assignShift(a.token,{key:k(),employeeId:first.account,shiftId:shift.id,date:today});
 const another=await assignShift(a.token,{key:k(),employeeId:other.account,shiftId:shift.id,date:today});
 assert.deepEqual((await readModel(first.token,{view:'assignments',page:1})).rows.map(r=>r.id),[assignment.id]);
 await assert.rejects(qr(first.token),e=>e.status===403);
 await assert.rejects(requestAbsence(first.token,{key:k(),assignmentId:another.id,kind:'sick',reason:'Other employee'}));
 const fresh=async()=>{const q=await qr(a.token);const {now}=(await seed.query('SELECT clock_timestamp() AS now')).rows[0];return {qr:q.token,fix:{lat:-6.2,lon:106.8,accuracy:10,capturedAt:+now-10}};};
 const input={key:k(),assignmentId:assignment.id,event:'in',...await fresh()};
 await assert.rejects(check(first.token,{...input,fix:{...input.fix,lat:-7}}));
 await assert.rejects(check(first.token,{...input,event:'out'}));
 const entry={...input,...await fresh()};
 const [entered,replay]=await Promise.all([check(first.token,entry),check(first.token,entry)]);
 assert.equal(entered.id,replay.id);
 assert.ok(entered.id);
 const exit={assignmentId:assignment.id,event:'out',...await fresh()};
 const results=await Promise.allSettled([k(),k()].map(key=>check(first.token,{...exit,key})));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
 const out=results.find(r=>r.status==='fulfilled').value;
 assert.ok(out.id);
 await assert.rejects(check(first.token,{key:k(),assignmentId:assignment.id,event:'out',...await fresh()}));
 const absence=await requestAbsence(other.token,{key:k(),assignmentId:another.id,kind:'sick',reason:'Sakit'});
 await assert.rejects(decide(other.token,{key:k(),requestId:absence.id,kind:'absence',approved:true,note:'Tidak boleh'}),e=>e.status===403);
 await decide(a.token,{key:k(),requestId:absence.id,kind:'absence',approved:true,note:'Disetujui'});
 await assert.rejects(check(other.token,{key:k(),assignmentId:another.id,event:'in',...await fresh()}));
 const correction=await requestCorrection(first.token,{key:k(),assignmentId:assignment.id,proposedIn:entered.at,proposedOut:out.at,reason:'Konfirmasi waktu'});
 await decide(a.token,{key:k(),requestId:correction.id,kind:'correction',approved:true,note:'Ditinjau'});
 assert.ok((await readModel(first.token,{view:'corrections',page:1})).rows[0].approved);
});

test('pooled connections discard context on rollback and cannot switch roles or edit audit history',async()=>{
 const a=await owner();
 const key=randomUUID();
 await assert.rejects(tenantTask(a.token,{write:true},async c=>{
  await c.query("INSERT INTO business_audit(tenant_id,actor_id,action,object_id) VALUES($1,$2,'rollback',$3)",[a.id,a.account,key]);
  throw Error('rollback fixture');
 }),/rollback fixture/);
 assert.equal((await seed.query('SELECT id FROM business_audit WHERE tenant_id=$1 AND object_id=$2',[a.id,key])).rowCount,0);
 const pool=db('tenant');
 const connections=await Promise.all(Array.from({length:6},()=>pool.connect()));
 try{
  for(const c of connections){
   const row=(await c.query("SELECT nullif(current_setting('mumix.tenant_id',true),'') AS tenant,nullif(current_setting('mumix.session_hash',true),'') AS session")).rows[0];
   assert.deepEqual(row,{tenant:null,session:null});
   assert.equal((await c.query('SELECT * FROM shifts')).rowCount,0);
  }
  for(const role of ['control','migrator'])await assert.rejects(connections[0].query('SET ROLE '+product+'_'+role),e=>e.code==='42501');
  for(const sql of ['DELETE FROM business_audit','UPDATE business_audit SET action=action','TRUNCATE business_audit'])await assert.rejects(connections[0].query(sql),e=>e.code==='42501');
 }finally{for(const c of connections)c.release();}
});

test('readiness detects a direct control grant even with RLS enabled',async()=>{
 assert.equal(await runtimeRoleReady(),true);
 await seed.query('GRANT SELECT ON business_audit TO '+product+'_control');
 try{assert.equal(await runtimeRoleReady(),false);}
 finally{await seed.query('REVOKE SELECT ON business_audit FROM '+product+'_control');}
 assert.equal(await runtimeRoleReady(),true);
});
