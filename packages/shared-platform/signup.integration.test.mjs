import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import pg from 'pg';
import {signup,signupEnabled} from '../../src/server/signup.mjs';
import {changeSignupSetting,grantSubscription,overview,savePlan} from '../../src/server/admin.mjs';
import {db,tenantTask} from '../../src/server/db.mjs';

const product='__PRODUCT__';
const url=new URL(process.env.MIGRATION_DATABASE_URL);
const suffix=url.pathname.slice(1).match(new RegExp('^'+product+'_test_([a-f0-9]{12})$'))?.[1];
if(process.env.PRODUCT_TEST_ONLY!=='1'||!suffix||
   !['localhost','127.0.0.1',`${product}-test-${suffix}-postgres`].includes(url.hostname)||
   url.username!==product+'_migrator') {
 throw Error('Disposable local fixture required');
}
Object.assign(process.env,{
 APP_ORIGIN:'https://signup.example.invalid',
 SMTP_OUTBOX_KEY:'b'.repeat(64),
 SMTP_HOST:'smtp.example.invalid',
 SMTP_PORT:'587',
 SMTP_SECURE:'false',
 SMTP_REQUIRE_TLS:'true',
 SMTP_USER:'sender@example.invalid',
 SMTP_FROM_EMAIL:'sender@example.invalid',
 SMTP_PASSWORD:'synthetic-only',
});
const seed=new pg.Client({connectionString:url.href});
await seed.connect();
after(async()=>{await Promise.all([seed.end(),db('control').end(),db('tenant').end()]);});

test('trial signup is atomic, isolated, expires read-only and can be renewed',async()=>{
 const adminToken=randomBytes(32).toString('hex');
 const email=randomUUID()+'@example.invalid';
 const ip=`2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::1`;
 let tenantId;
 let createdAdmin=false;
 let {rows:[admin]}=await seed.query("SELECT id FROM accounts WHERE role='ADMIN'");
 if(!admin){
  const {rows}=await seed.query("INSERT INTO accounts(id,username,password_hash,role,must_change_password) VALUES($1,$2,'synthetic','ADMIN',false) RETURNING id",[randomUUID(),randomUUID()+'@example.invalid']);
  admin=rows[0];
  createdAdmin=true;
 }
 await seed.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')",[createHash('sha256').update(adminToken).digest('hex'),admin.id]);
 assert.equal(await signupEnabled(),false);
 assert.equal(await signup.request(email,ip),'unavailable');
 await changeSignupSetting(adminToken,{enabled:true});
 try{
  assert.equal(await signupEnabled(),true);
  const requests=await Promise.all(Array.from({length:4},()=>signup.request(email,ip)));
  assert.equal(requests.filter(x=>x==='sent').length,1);
  assert.equal(requests.filter(x=>x==='rate_limited').length,3);
  let message='';
  assert.equal(await signup.deliverNext({async send(mail){message=mail.text;}}),true);
  const code=message.match(/\b\d{6}\b/)?.[0];
  assert.ok(code);
  const verified=await Promise.all(Array.from({length:3},()=>signup.verify({email,code},ip)));
  assert.equal(verified.filter(x=>x.status==='verified').length,1);
  const proof=verified.find(x=>x.status==='verified').proof;
  const input={email,proof,name:'Status',password:'synthetic password 12345'};
  const results=await Promise.all(Array.from({length:3},()=>signup.complete(input,ip)));
  assert.equal(results.filter(x=>x.status==='created').length,1);
  const session=results.find(x=>x.status==='created').session;
  const {rows:[account]}=await db('control').query(`SELECT a.id,a.tenant_id,o.slug,o.subscription_end,t.started_at,t.ends_at
   FROM accounts a JOIN outlets o ON o.id=a.tenant_id JOIN signup_trials t ON t.tenant_id=o.id WHERE a.username=$1`,[email]);
  assert.ok(account);
  tenantId=account.tenant_id;
  assert.notEqual(account.slug,'status');
  assert.equal(account.ends_at.getTime()-account.started_at.getTime(),30*86400000);
  assert.equal((await signup.trialStatus(session)).active,true);
  assert.equal((await signup.trialStatus(session)).paid_scheduled,false);
  await assert.rejects(signup.trialStatus(adminToken),e=>e.status===403);
  assert.equal((await seed.query('SELECT count(*)::int AS n FROM accounts WHERE username=$1',[email])).rows[0].n,1);
  const activeTrial=await overview(adminToken,{q:email,status:'uji-coba'});
  assert.equal(activeTrial.outlets.length,1);
  assert.equal(activeTrial.outlets[0].is_trial,true);
  assert.ok(activeTrial.signup.activeTrials>=1);
  const plan=await savePlan(adminToken,{name:'Synthetic',description:'',durationDays:30,price:100,regularPrice:null,featured:false,active:true});
  await grantSubscription(adminToken,{tenantId:account.tenant_id,planId:plan.id,requestKey:randomUUID(),expectedEnd:account.subscription_end.toISOString(),activate:false});
  const {rows:[period]}=await db('control').query(`SELECT s.starts_at=t.ends_at AS exact
   FROM subscriptions s JOIN signup_trials t ON t.tenant_id=s.tenant_id WHERE s.tenant_id=$1`,[account.tenant_id]);
  assert.equal(period.exact,true);
  assert.equal((await signup.trialStatus(session)).paid_scheduled,true);
  assert.equal((await overview(adminToken,{q:email,status:'uji-coba'})).outlets[0].is_trial,true);
  const other=randomUUID();
  await seed.query("INSERT INTO outlets(id,name,slug,subscription_end) VALUES($1,'Other',$2,clock_timestamp()+interval '1 day')",[other,'fixture-'+other]);
  const visible=await tenantTask(session,{},async c=>(await c.query('SELECT id FROM outlets ORDER BY id')).rows);
  assert.deepEqual(visible,[{id:account.tenant_id}]);
  await db('control').query("UPDATE signup_trials SET started_at=clock_timestamp()-interval '31 days',ends_at=clock_timestamp()-interval '1 second' WHERE tenant_id=$1",[account.tenant_id]);
  await seed.query("UPDATE outlets SET subscription_end=clock_timestamp()-interval '1 second' WHERE id=$1",[account.tenant_id]);
  assert.equal((await tenantTask(session,{},async c=>(await c.query('SELECT id FROM outlets WHERE id=$1',[account.tenant_id])).rowCount)),1);
  await assert.rejects(tenantTask(session,{write:true},async()=>{}),e=>e.status===403);
  const {rows:[expired]}=await seed.query('SELECT subscription_end FROM outlets WHERE id=$1',[account.tenant_id]);
  await grantSubscription(adminToken,{tenantId:account.tenant_id,planId:plan.id,requestKey:randomUUID(),expectedEnd:expired.subscription_end.toISOString(),activate:false});
  await tenantTask(session,{write:true},async()=>{});
  const renewed=await overview(adminToken,{q:email});
  assert.equal(renewed.outlets[0].is_trial,false);
  assert.equal((await overview(adminToken,{q:email,status:'uji-coba'})).outlets.length,0);
  const replacement=randomUUID()+'@example.invalid';
  await seed.query('UPDATE accounts SET username=$2 WHERE id=$1',[account.id,replacement]);
  assert.ok((await seed.query('SELECT 1 FROM signup_seen_emails WHERE email_hash=signup_email_identity($1)',[email])).rowCount);
 }finally{
  if(tenantId)await db('control').query(`UPDATE notification_outbox
   SET status='expired',claim_id=NULL,lease_until=NULL,updated_at=clock_timestamp()
   WHERE scope_id=$1 AND status IN ('queued','processing')`,[tenantId]);
  const emailHash=createHmac('sha256',Buffer.from(process.env.SMTP_OUTBOX_KEY,'hex'))
   .update(['signup','email',email].join('\0')).digest('hex');
  await db('control').query(`UPDATE signup_outbox SET status='expired',payload=NULL,claim_id=NULL,lease_until=NULL,updated_at=clock_timestamp()
   WHERE email_hash=$1 AND status IN ('queued','processing')`,[emailHash]);
  await changeSignupSetting(adminToken,{enabled:false});
  await seed.query('DELETE FROM sessions WHERE token_hash=$1',[createHash('sha256').update(adminToken).digest('hex')]);
  if(createdAdmin){
   await seed.query('DELETE FROM platform_audit WHERE actor_id=$1',[admin.id]);
   await seed.query('DELETE FROM subscriptions WHERE admin_id=$1',[admin.id]);
   await seed.query('DELETE FROM sessions WHERE account_id=$1',[admin.id]);
   await seed.query('DELETE FROM accounts WHERE id=$1',[admin.id]);
  }
 }
});
