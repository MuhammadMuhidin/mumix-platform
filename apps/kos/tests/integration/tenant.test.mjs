import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {saveProfile} from '../../src/server/profile.mjs';
import {db,runtimeRoleReady,tenantTask} from '../../src/server/db.mjs';
import {saveRoom,saveOccupant,createLease,endLease,reviewFinalPeriod,generateRent,addCharge,receiveRent,recordDeposit,recordComplaint} from '../../src/server/service.mjs';
const product='kos';
if(process.env.PRODUCT_TEST_ONLY!=='1'||!new RegExp('^'+product+'_test_[a-f0-9]{12}$').test(new URL(process.env.MIGRATION_DATABASE_URL).pathname.slice(1)))throw Error('Disposable fixture required');
const seed=new pg.Client({connectionString:process.env.MIGRATION_DATABASE_URL});await seed.connect();
after(async()=>{await Promise.all([seed.end(),db('control').end(),db('tenant').end()]);});
async function owner(){const id=randomUUID(),account=randomUUID(),token=randomBytes(32).toString('hex');await seed.query("INSERT INTO outlets(id,slug,name,subscription_end) VALUES($1,$2,'Fixture',now()+interval '1 day')",[id,'fixture-'+id]);await seed.query("INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password,email_verified_at) VALUES($1,$2,$3,'fixture','OWNER',false,now())",[account,id,account+'@example.invalid']);await seed.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(token).digest('hex'),account]);return {id,token,account};}
test('database denies cross-tenant access, preserves idempotency and blocks expired writes',async()=>{const a=await owner(),b=await owner();const input={key:randomUUID(),...{"name":"Fixture room","description":"","monthlyPrice":400000,"yearlyPrice":null,"active":true,"publicVisible":true}};const created=await saveRoom(a.token,input);assert.equal((await saveRoom(a.token,input)).id,created.id);await assert.rejects(saveRoom(a.token,{...input,name:'Changed'}),e=>e.status===409);assert.equal(await tenantTask(b.token,{},async c=>(await c.query('SELECT id FROM rooms WHERE id=$1',[created.id])).rowCount),0);await assert.rejects(db('control').query('SELECT * FROM rooms'),e=>e.code==='42501');await assert.rejects(saveRoom(b.token,{...input,key:randomUUID(),id:created.id}));await seed.query("UPDATE outlets SET subscription_end=now()-interval '1 second' WHERE id=$1",[a.id]);assert.equal(await tenantTask(a.token,{},async c=>(await c.query('SELECT id FROM rooms WHERE id=$1',[created.id])).rowCount),1);await assert.rejects(saveRoom(a.token,{...input,key:randomUUID()}),e=>e.status===403);});

test('owner profile is scoped, validated and immutable after expiry',async()=>{const a=await owner(),b=await owner();const input={key:randomUUID(),name:'Profil baru',address:'Alamat contoh',contact:'628123456789',timezone:'Asia/Makassar'};assert.equal((await saveProfile(a.token,input)).id,a.id);assert.equal((await saveProfile(a.token,input)).id,a.id);const actual=await tenantTask(b.token,{},async c=>(await c.query('SELECT id,name FROM outlets ORDER BY id')).rows);assert.deepEqual(actual,[{id:b.id,name:'Fixture'}]);await assert.rejects(saveProfile(a.token,{...input,key:randomUUID(),contact:'invalid'}),e=>e.status===400);await seed.query("UPDATE outlets SET subscription_end=now()-interval '1 second' WHERE id=$1",[a.id]);await assert.rejects(saveProfile(a.token,{...input,key:randomUUID()}),e=>e.status===403);});

import {privateStatus,publicRooms} from '../../src/server/portal.mjs';
test('Kos monthly lease, automatic invoices, partial settlement, deposit and public availability',async()=>{
 const a=await owner(),k=()=>randomUUID(),slug='fixture-'+a.id;
 const room=await saveRoom(a.token,{key:k(),name:'A1',description:'Kamar',monthlyPrice:400000,yearlyPrice:4000000,active:true,publicVisible:true});
 assert.ok((await publicRooms(slug,1,'fixture')).rooms.some(r=>r.id===room.id));
 const first=await saveOccupant(a.token,{key:k(),name:'Penghuni',phone:'628123456789'});
 const second=await saveOccupant(a.token,{key:k(),name:'Teman',phone:'628123456780'});
 const {today}= (await seed.query("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date::text AS today")).rows[0];
 const leaseInput={key:k(),roomId:room.id,occupantIds:[first.id,second.id],responsibleId:first.id,start:today,end:null,cycle:'monthly',deposit:100000};
 const lease=await createLease(a.token,leaseInput);
 assert.equal((await createLease(a.token,leaseInput)).id,lease.id);
 await assert.rejects(createLease(a.token,{...leaseInput,key:k()}));
 assert.ok(!(await publicRooms(slug,1,'fixture')).rooms.some(r=>r.id===room.id));
 await db('control').query('SELECT issue_due_rent()');await db('control').query('SELECT issue_due_rent()');
 await generateRent(a.token,{key:k(),leaseId:lease.id});
 let doc=await privateStatus({token:lease.token},'fixture');
 assert.equal(doc.invoices.length,1);const invoiceId=doc.invoices[0].id;
 await addCharge(a.token,{key:k(),invoiceId,kind:'water',description:'Air',amount:25000});
 const partial={key:k(),invoiceId,amount:100000,method:'cash'};
 const [paid,replay]=await Promise.all([receiveRent(a.token,partial),receiveRent(a.token,partial)]);
 assert.deepEqual(replay,paid);
 await assert.rejects(receiveRent(a.token,{key:k(),invoiceId,amount:325001,method:'cash'}));
 const final=await Promise.allSettled([k(),k()].map(key=>receiveRent(a.token,{key,invoiceId,amount:325000,method:'bank'})));
 assert.equal(final.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(final.find(r=>r.status==='rejected').reason.status,409);
 assert.equal((await seed.query("SELECT key FROM business_requests WHERE tenant_id=$1 AND operation='rent_payment'",[a.id])).rowCount,2);
 await recordDeposit(a.token,{key:k(),leaseId:lease.id,direction:'received',amount:100000,note:'Deposit'});
 await recordDeposit(a.token,{key:k(),leaseId:lease.id,direction:'returned',amount:50000,note:'Pengembalian'});
 await assert.rejects(recordDeposit(a.token,{key:k(),leaseId:lease.id,direction:'returned',amount:50001,note:'Melebihi saldo'}));
 await recordComplaint(a.token,{key:k(),leaseId:lease.id,note:'Keluhan kamar'});
 doc=await privateStatus({token:lease.token},'fixture');
 assert.equal(Number(doc.invoices[0].paid),425000);
 assert.equal(Number(doc.invoices[0].rent),400000);
 await assert.rejects(saveProfile(a.token,{key:k(),name:'Fixture',address:'',contact:'',timezone:'Asia/Makassar'}));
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
   assert.equal((await c.query('SELECT * FROM rooms')).rowCount,0);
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

test('yearly leap-day rent and a reviewed partial period cannot be rewritten by extending the lease',async()=>{
 const a=await owner(),k=()=>randomUUID();
 const room=await saveRoom(a.token,{key:k(),name:'Tahunan',description:'Kamar',monthlyPrice:500000,yearlyPrice:5000000,active:true,publicVisible:true});
 const person=await saveOccupant(a.token,{key:k(),name:'Penyewa',phone:'628123456789'});
 const lease=await createLease(a.token,{key:k(),roomId:room.id,occupantIds:[person.id],responsibleId:person.id,start:'2020-02-29',end:'2021-04-01',cycle:'yearly',deposit:0});
 await Promise.all([db('control').query('SELECT issue_due_rent()'),generateRent(a.token,{key:k(),leaseId:lease.id})]);
 const review={key:k(),leaseId:lease.id,period:1,rent:400000,note:'Periode akhir'};
 await assert.rejects(reviewFinalPeriod(a.token,{...review,rent:5000001}),e=>e.status===409);
 const [first,replay]=await Promise.all([reviewFinalPeriod(a.token,review),reviewFinalPeriod(a.token,review)]);
 assert.deepEqual(first,replay);
 for(const end of ['2021-03-31','2021-04-02']){
  await assert.rejects(endLease(a.token,{key:k(),leaseId:lease.id,end}),e=>e.status===409);
  await assert.rejects(seed.query('UPDATE leases SET ends_on=$2 WHERE id=$1',[lease.id,end]),e=>e.code==='23514');
 }
 await db('control').query('SELECT issue_due_rent()');
 const rows=(await seed.query('SELECT period,due_on::text,ends_on::text,rent::text FROM rent_invoices WHERE lease_id=$1 ORDER BY period',[lease.id])).rows;
 assert.deepEqual(rows,[
  {period:0,due_on:'2020-02-29',ends_on:'2021-02-28',rent:'5000000'},
  {period:1,due_on:'2021-02-28',ends_on:'2021-04-01',rent:'400000'}
 ]);
});
