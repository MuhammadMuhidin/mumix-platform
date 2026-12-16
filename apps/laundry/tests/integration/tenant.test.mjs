import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {saveProfile} from '../../src/server/profile.mjs';
import {db,tenantTask} from '../../src/server/db.mjs';
import {saveService,saveCustomer,createOrder,changeStatus,receivePayment,recordComplaint,privateLink} from '../../src/server/service.mjs';
const product='laundry';
if(process.env.PRODUCT_TEST_ONLY!=='1'||!new RegExp('^'+product+'_test_[a-f0-9]{12}$').test(new URL(process.env.MIGRATION_DATABASE_URL).pathname.slice(1)))throw Error('Disposable fixture required');
const seed=new pg.Client({connectionString:process.env.MIGRATION_DATABASE_URL});await seed.connect();
after(async()=>{await Promise.all([seed.end(),db('control').end(),db('tenant').end()]);});
async function owner(){const id=randomUUID(),account=randomUUID(),token=randomBytes(32).toString('hex');await seed.query("INSERT INTO outlets(id,slug,name,subscription_end) VALUES($1,$2,'Fixture',now()+interval '1 day')",[id,'fixture-'+id]);await seed.query("INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password,email_verified_at) VALUES($1,$2,$3,'fixture','OWNER',false,now())",[account,id,account+'@example.invalid']);await seed.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(token).digest('hex'),account]);return {id,token,account};}
test('database denies cross-tenant access, preserves idempotency and blocks expired writes',async()=>{const a=await owner(),b=await owner();const input={key:randomUUID(),...{"name":"Fixture wash","unit":"kg","price":8000,"durationMinutes":60,"active":true}};const created=await saveService(a.token,input);assert.equal((await saveService(a.token,input)).id,created.id);await assert.rejects(saveService(a.token,{...input,name:'Changed'}),e=>e.status===409);assert.equal(await tenantTask(b.token,{},async c=>(await c.query('SELECT id FROM laundry_services WHERE id=$1',[created.id])).rowCount),0);await assert.rejects(db('control').query('SELECT * FROM laundry_services'),e=>e.code==='42501');await assert.rejects(saveService(b.token,{...input,key:randomUUID(),id:created.id}));await seed.query("UPDATE outlets SET subscription_end=now()-interval '1 second' WHERE id=$1",[a.id]);assert.equal(await tenantTask(a.token,{},async c=>(await c.query('SELECT id FROM laundry_services WHERE id=$1',[created.id])).rowCount),1);await assert.rejects(saveService(a.token,{...input,key:randomUUID()}),e=>e.status===403);});

test('owner profile is scoped, validated and immutable after expiry',async()=>{const a=await owner(),b=await owner();const input={key:randomUUID(),name:'Profil baru',address:'Alamat contoh',contact:'628123456789',timezone:'Asia/Makassar'};assert.equal((await saveProfile(a.token,input)).id,a.id);assert.equal((await saveProfile(a.token,input)).id,a.id);const actual=await tenantTask(b.token,{},async c=>(await c.query('SELECT id,name FROM outlets ORDER BY id')).rows);assert.deepEqual(actual,[{id:b.id,name:'Fixture'}]);await assert.rejects(saveProfile(a.token,{...input,key:randomUUID(),contact:'invalid'}),e=>e.status===400);await seed.query("UPDATE outlets SET subscription_end=now()-interval '1 second' WHERE id=$1",[a.id]);await assert.rejects(saveProfile(a.token,{...input,key:randomUUID()}),e=>e.status===403);});

import {privateStatus} from '../../src/server/portal.mjs';
import {privateDocument} from '../../src/server/private-document.mjs';
test('Laundry complete mixed-service receipt, snapshot, settlement and private projection',async()=>{
 const a=await owner(),b=await owner(),k=()=>randomUUID();
 const kg=await saveService(a.token,{key:k(),name:'Kiloan',unit:'kg',price:8000,durationMinutes:60,active:true});
 const piece=await saveService(a.token,{key:k(),name:'Satuan',unit:'piece',price:5000,durationMinutes:90,active:true});
 const customer=await saveCustomer(a.token,{key:k(),name:'Pelanggan',phone:'628123456789'});
 const input={key:k(),customerId:customer.id,lines:[{serviceId:kg.id,quantity:1500},{serviceId:piece.id,quantity:2}],note:''};
 const order=await createOrder(a.token,input);
 assert.equal(order.total,22000);assert.equal((await createOrder(a.token,input)).id,order.id);
 await saveService(a.token,{key:k(),id:kg.id,name:'Tarif baru',unit:'kg',price:9000,durationMinutes:60,active:true});
 await assert.rejects(changeStatus(a.token,{key:k(),orderId:order.id,status:'ready'}));
 await changeStatus(a.token,{key:k(),orderId:order.id,status:'processing'});
 await changeStatus(a.token,{key:k(),orderId:order.id,status:'ready'});
 await assert.rejects(changeStatus(a.token,{key:k(),orderId:order.id,status:'collected'}));
 const pay={key:k(),orderId:order.id,amount:22000,method:'cash',reference:''};
 await receivePayment(a.token,pay);await receivePayment(a.token,pay);
 await assert.rejects(receivePayment(a.token,{...pay,key:k(),amount:1}));
 await changeStatus(a.token,{key:k(),orderId:order.id,status:'collected'});
 await recordComplaint(a.token,{key:k(),orderId:order.id,note:'Catatan pelanggan'});
 await assert.rejects(privateLink(b.token,{id:order.id}));
 const doc=await privateStatus({token:order.token},'fixture');
 assert.equal(doc.status,'collected');assert.equal(Number(doc.paid),22000);assert.equal(Number(doc.lines.find(l=>l.name==='Kiloan').unitPrice),8000);
 assert.equal((await privateDocument({token:order.token},'fixture')).documentKind,'note');
 await assert.rejects(privateStatus({token:'0'.repeat(64)},'fixture'),e=>e.status===404);
});
