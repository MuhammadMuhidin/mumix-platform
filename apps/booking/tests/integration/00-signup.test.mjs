// Signup yields to other due mail, so run this suite before unrelated queue fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import pg from 'pg';

const url=process.env.CONTROL_DATABASE_URL;
if(process.env.BOOKING_TEST_ONLY!=='1'||!url||!/^booking_test_[a-z0-9_]+$/.test(new URL(url).pathname.slice(1)))throw Error('Disposable booking_test_* database required');
Object.assign(process.env,{
 BOOKING_TOKEN_SECRET:randomBytes(32).toString('hex'),SMTP_OUTBOX_KEY:randomBytes(32).toString('hex'),APP_ORIGIN:'http://127.0.0.1:3151',
 SMTP_HOST:'smtp.example.test',SMTP_PORT:'465',SMTP_SECURE:'true',SMTP_REQUIRE_TLS:'true',SMTP_USER:'noreply@example.test',SMTP_FROM_EMAIL:'noreply@example.test',SMTP_PASSWORD:'synthetic-fixture',
});
const {signup,onTrial}=await import('../../src/server/signup.mjs');
const {notificationWorker}=await import('../../src/server/recovery.mjs');
const {adminCommand,adminList,adminSubscriptionHistory}=await import('../../src/server/admin.mjs');
const {login,session,hashPassword}=await import('../../src/server/auth.mjs');
const {publicCatalog}=await import('../../src/server/public.mjs');
const {closePools}=await import('../../src/server/db.mjs');
const database=new pg.Client({connectionString:url});await database.connect();
test.after(async()=>{await database.query('UPDATE signup_settings SET enabled=false');await database.end();await closePools();});

const password='synthetic trial password';
const address=()=>'trial-'+randomUUID()+'@example.test';
const rows=async(sql,values)=>(await database.query(sql,values)).rows;
const ownedTenants=[];
async function admin(){
 const username='admin-'+randomUUID();
 await database.query("INSERT INTO accounts(role,username,password_hash) VALUES('admin',$1,$2)",[username,await hashPassword(password)]);
 const {raw}=await login(username,password,'admin');
 return session(raw,['admin']);
}
async function codeFor(email){
 // Signup mail yields to due notifications; expire only this test's fixtures.
 await database.query("UPDATE notification_outbox SET status='expired' WHERE scope_id=ANY($1::uuid[]) AND status='queued'",[ownedTenants]);
 assert.equal(await signup.request(email,'untrusted-proxy'),'sent');
 let message;
 assert.equal(await signup.deliverNext({send:async value=>{message=value;}}),true);
 assert.equal(message?.to,email);
 return message.text.match(/\d{6}/)[0];
}
async function proofFor(email){
 const result=await signup.verify({email,code:await codeFor(email)},'untrusted-proxy');
 assert.equal(result.status,'verified');
 return result.proof;
}
const complete=(email,proof,name)=>signup.complete({email,proof,password,name},'untrusted-proxy');
const tenantOf=async email=>(await rows('SELECT t.* FROM tenants t JOIN accounts a ON a.tenant_id=t.id WHERE a.username=$1',[email]))[0];

test('the disabled-by-default switch is admin controlled and gates signup',async()=>{
 assert.equal((await rows('SELECT enabled FROM signup_settings'))[0].enabled,false);
 assert.equal(await signup.request(address(),'untrusted-proxy'),'unavailable');
 const actor=await admin(),host=process.env.SMTP_HOST;
 delete process.env.SMTP_HOST;
 try{await assert.rejects(()=>adminCommand(actor,{action:'set_signup',enabled:true}),e=>e.status===503);}
 finally{process.env.SMTP_HOST=host;}
 await adminCommand(actor,{action:'set_signup',enabled:true});
 assert.equal((await adminList()).signupEnabled,true);
});

test('signup delivery yields to due notifications',async()=>{
 const email=address();
 assert.equal(await signup.request(email,'untrusted-proxy'),'sent');
 await database.query("SELECT enqueue_system_notification('account.password-updated','account',$1::uuid,$2)",[randomUUID(),randomUUID()]);
 const unexpected=[];
 const mailer={send:async value=>{unexpected.push(value);}};
 assert.equal(await signup.deliverNext(mailer),false);
 assert.equal(await notificationWorker.deliverNext(mailer),true);
 assert.deepEqual(unexpected,[]);
 let message;
 assert.equal(await signup.deliverNext({send:async value=>{message=value;}}),true);
 assert.equal(message?.to,email);
 assert.equal((await signup.verify({email,code:message.text.match(/\d{6}/)[0]},'untrusted-proxy')).status,'verified');
});

test('concurrent completion creates one private trial; renewal keeps the remaining days',async()=>{
 const email=address(),proof=await proofFor(email),name='Studio Uji '+randomUUID().slice(0,8);
 const results=await Promise.all([complete(email,proof,name),complete(email,proof,name)]);
 assert.deepEqual(results.map(r=>r.status).sort(),['created','invalid_code']);
 const owner=await session(results.find(r=>r.session).session,['owner']),tenant=await tenantOf(email);
 ownedTenants.push(tenant.id);
 assert.equal(owner.tenant_id,tenant.id);
 assert.equal(tenant.published_at,null);
 assert.ok(Math.abs(tenant.expires_at-Date.now()-30*86400000)<60000);
 assert.equal(await onTrial(tenant.id),true);
 const listed=(await adminList()).tenants.find(t=>t.id===tenant.id);
 if(listed)assert.equal(listed.trial,true);
 assert.equal((await rows("SELECT 1 FROM notification_outbox WHERE scope_id=$1 AND kind='subscription.activated'",[tenant.id])).length,0);
 assert.equal((await rows("SELECT 1 FROM notification_outbox WHERE scope_id=$1 AND kind='subscription.expired'",[tenant.id])).length,1);

 const actor=await admin();
 const plan=await adminCommand(actor,{action:'create_package',name:'Paket '+randomUUID(),description:'',price:1000,durationDays:30});
 const renew={action:'renew',tenantId:tenant.id,packageId:plan.id,reference:'ref-'+randomUUID(),expectedEnd:tenant.expires_at.toISOString()};
 const [first,replay]=await Promise.all([adminCommand(actor,renew),adminCommand(actor,renew)]);
 assert.equal(first.id,replay.id);
 assert.equal((await tenantOf(email)).expires_at-tenant.expires_at,30*86400000);
 assert.equal((await adminSubscriptionHistory(actor,tenant.id,1)).items[0].transaction_type,'Konversi uji coba');
 assert.equal(await onTrial(tenant.id),false);
});

test('an address claimed after verification never creates a second account',async()=>{
 const email=address(),proof=await proofFor(email);
 await database.query("INSERT INTO accounts(role,username,password_hash) VALUES('admin',$1,'unusable')",[email]);
 assert.equal((await complete(email,proof,'Usaha Bentrok')).status,'invalid_code');
 assert.equal(await tenantOf(email),undefined);
});

test('colliding and reserved names get their own slug; expiry stops the public page',async()=>{
 const taken='dup-'+randomUUID().slice(0,8);
 await database.query('INSERT INTO tenants(name,slug) VALUES($1,$1)',[taken]);
 for(const name of [taken,'Register']){
  const email=address();
  assert.equal((await complete(email,await proofFor(email),name)).status,'created');
  const tenant=await tenantOf(email);
  ownedTenants.push(tenant.id);
  assert.match(tenant.slug,new RegExp('^'+name.toLowerCase()+'-\\d+$'));
  await database.query("UPDATE tenants SET publication='live',published_at=now(),expires_at=now()-interval '1 second' WHERE id=$1",[tenant.id]);
  assert.equal((await publicCatalog(tenant.slug)).accepting??false,false);
 }
});

test('an address an administrator moved away from cannot start a trial',async()=>{
 const email=address(),username=address();
 await database.query("INSERT INTO accounts(role,username,password_hash) VALUES('admin',$1,'unusable')",[email]);
 await database.query('UPDATE accounts SET username=$2 WHERE username=$1',[email,username]);
 assert.equal(await signup.request(email,'untrusted-proxy'),'sent');
 const hash=createHmac('sha256',Buffer.from(process.env.SMTP_OUTBOX_KEY,'hex')).update(['signup','email',email].join('\0')).digest('hex');
 assert.equal((await rows('SELECT count(*)::int AS n FROM signup_requests WHERE email_hash=$1',[hash]))[0].n,0);
});

test('register cannot be newly claimed as a business address',async()=>{
 await assert.rejects(()=>database.query("INSERT INTO tenants(name,slug) VALUES('Fixture','register')"),e=>e.code==='23514');
 const [{id}]=await rows("INSERT INTO tenants(name) VALUES('Fixture') RETURNING id");
 await assert.rejects(()=>database.query("UPDATE tenants SET slug='register' WHERE id=$1",[id]),e=>e.code==='23514');
});
