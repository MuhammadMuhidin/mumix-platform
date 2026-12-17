import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes,randomUUID} from 'node:crypto';import pg from 'pg';
const url=process.env.CONTROL_DATABASE_URL;
if(process.env.BOOKING_TEST_ONLY!=='1'||!url||!/^booking_test_[a-z0-9_]+$/.test(new URL(url).pathname.slice(1)))throw Error('Disposable booking_test_* database required');
for(const [boundary,value] of Object.entries({control:url,tenant:process.env.TENANT_DATABASE_URL,public:process.env.PUBLIC_DATABASE_URL})){
 const fixture=new URL(value),base=new URL(url);
 if(fixture.username!=='booking_'+boundary||fixture.host!==base.host||fixture.pathname!==base.pathname)throw Error('Unexpected fixture identity');
}
process.env.BOOKING_TOKEN_SECRET=randomBytes(32).toString('hex');
process.env.APP_ORIGIN='http://127.0.0.1:3151';
process.env.SMTP_OUTBOX_KEY=randomBytes(32).toString('hex');
const {availability,createBooking}=await import('../../src/server/engine.mjs');const {db,closePools,runtimeRoleReady}=await import('../../src/server/db.mjs');const {status}=await import('../../src/server/public.mjs');
const dbAdmin=new pg.Client({connectionString:url});await dbAdmin.connect();
const config={schedule:Array.from({length:7},(_,day)=>({day,start:0,end:1440})),leadMin:0,leadMax:43200,holdMinutes:30,retryMinutes:15,maxRetries:2,lateMinutes:15};
const policy={pricing:'session',perParticipant:false,rates:[],depositKind:'percent',depositValue:50,settleBefore:'complete',refundRules:[],reschedule:{enabled:false,cutoffMinutes:0,maxChanges:0,confirmation:'manual'},fields:[],description:''};
// Seed each plane through its restricted login. The migrator never serves application calls.
const tenantFixture=new pg.Client({connectionString:process.env.TENANT_DATABASE_URL});await tenantFixture.connect();
const q=async(sql,params=[],client=dbAdmin)=>{
 await client.query('BEGIN');
 try{
  if(typeof params[0]==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params[0]))
   await client.query("SELECT set_config('booking.tenant_id',$1,true)",[params[0]]);
  const result=await client.query(sql,params);await client.query('COMMIT');return result;
 }catch(e){await client.query('ROLLBACK');throw e;}
};
const business=(sql,params)=>q(sql,params,tenantFixture);
async function fixture(kind='exclusive'){
 const slug='test-'+randomUUID(),t=(await q("INSERT INTO tenants(slug,name,publication,published_at,expires_at,config) VALUES($1,'Fixture','live',now(),now()+interval '2 days',$2) RETURNING id",[slug,JSON.stringify(config)])).rows[0].id;
 const s=(await business("INSERT INTO services(tenant_id,name,confirmation,payment_mode,duration_min,duration_max,duration_step,min_participants,max_participants,price,config) VALUES($1,'Fixture','auto','onsite',60,60,60,1,4,10000,$2) RETURNING id",[t,JSON.stringify(policy)])).rows[0].id;
 const resource=(await business('INSERT INTO resources(tenant_id,name,kind,capacity) VALUES($1,$2,$3,$4) RETURNING id',[t,'Resource',kind,kind==='shared'?3:1])).rows[0].id;
 await business("INSERT INTO service_resources(tenant_id,service_id,resource_id,group_key,selection) VALUES($1,$2,$3,'main','auto')",[t,s,resource]);
 const start=new Date(Math.ceil((Date.now()+3600000)/60000)*60000),end=new Date(+start+3600000);
 let sessionId=null;if(kind==='shared'){sessionId=(await business('INSERT INTO service_sessions(tenant_id,service_id,resource_id,starts_at,ends_at,capacity) VALUES($1,$2,$3,$4,$5,3) RETURNING id',[t,s,resource,start,end])).rows[0].id;await business('INSERT INTO session_resources(tenant_id,session_id,resource_id,starts_at,ends_at) VALUES($1,$2,$3,$4,$5)',[t,sessionId,resource,start,end]);}
 return {t,slug,s,range:{serviceId:s,start:start.toISOString(),end:end.toISOString(),participants:kind==='shared'?2:1,selected:{},sessionId}};
}
async function request(f,range=f.range){const v=await availability(f.slug,range);return {...range,quoteHash:v.quoteHash,consent:true,customerName:'Fixture',phone:'081234567890',answers:{},methodId:null,key:randomBytes(32).toString('hex')};}
test('reservation catalog writes enforce the simple contract and retain legacy snapshots',async()=>{
 const f=await fixture(),owner=await accountFor(f.t),foreign=await fixture('shared');
 const {catalogCommand}=await import('../../src/server/catalog.mjs');
 const {changeOptions,changePreview,publicChange}=await import('../../src/server/lifecycle.mjs');
 const r=(await catalogCommand(owner.actor,{action:'resource',data:{name:'Studio baru',kind:'exclusive',capacity:1}})).id;
 const v={name:'Layanan sederhana',confirmation:'auto',paymentMode:'onsite',durationMin:60,durationMax:60,durationStep:60,bufferBefore:0,bufferAfter:0,minParticipants:1,maxParticipants:1,price:10000,groups:[{key:'utama',selection:'manual',resources:[r]}],config:{...policy,settleBefore:'checkin',autoComplete:true,operatorOnlyReschedule:true,reschedule:{enabled:true,cutoffMinutes:0,maxChanges:1,confirmation:'manual'}}};
 for(const data of [{...v,durationMax:120},{...v,config:{...v.config,operatorOnlyReschedule:false}},{...v,groups:[{key:'utama',selection:'auto',resources:[r]}]}]){
  for(const preview of [true,false])await assert.rejects(()=>catalogCommand(owner.actor,{action:'service',data},preview),e=>e.status===400);
 }
 const foreignResource=(await business('SELECT id FROM resources WHERE tenant_id=$1',[foreign.t])).rows[0].id;
 await assert.rejects(()=>catalogCommand(owner.actor,{action:'service',data:{...v,groups:[{key:'utama',selection:'manual',resources:[foreignResource]}]}}),e=>e.status===400);
 await assert.rejects(()=>catalogCommand(owner.actor,{action:'resource',data:{name:'Bersama',kind:'shared',capacity:3}}),e=>e.status===400);
 const old=await createBooking(f.slug,await request(f));
 const id=(await catalogCommand(owner.actor,{action:'service',data:v})).id;
 const range={...f.range,serviceId:id,selected:{utama:r}};
 const b=await createBooking(f.slug,await request(f,range));
 const doc=await status(b.token);assert.equal(doc.operatorOnlyReschedule,true);assert.equal(doc.settleBefore,'checkin');
 assert.notEqual((await status(old.token)).operatorOnlyReschedule,true);
 await assert.rejects(()=>changeOptions(b.token),e=>e.status===403);
 await assert.rejects(()=>changePreview(b.token,'slots',[]),e=>e.status===403);
 await assert.rejects(()=>publicChange(b.token,{start:new Date(Date.parse(range.start)+7200000).toISOString(),end:new Date(Date.parse(range.end)+7200000).toISOString(),selected:range.selected,sessionId:null,key:randomBytes(32).toString('hex')}),e=>e.status===403);
});
test('concurrent exclusive booking is serialized and replay is idempotent',async()=>{
 const f=await fixture(),x=await request(f),y=await request(f);
 const all=await Promise.allSettled([createBooking(f.slug,x),createBooking(f.slug,y)]);assert.equal(all.filter(v=>v.status==='fulfilled').length,1);
 const index=all.findIndex(v=>v.status==='fulfilled'),ok=all[index].value,replay=await createBooking(f.slug,index===0?x:y);assert.equal(replay.id,ok.id);assert.equal(replay.token,ok.token);assert.equal((await status(ok.token)).id,ok.id);
});
test('shared capacity counts holds/confirmed bookings across connections',async()=>{const f=await fixture('shared'),x=await request(f),y=await request(f);const res=await Promise.allSettled([createBooking(f.slug,x),createBooking(f.slug,y)]);assert.equal(res.filter(v=>v.status==='fulfilled').length,1);});
test('database RLS denies missing scope, foreign reads and writes, and resets after commit',async()=>{
 const f=await fixture(),g=await fixture();
 const client=await db('tenant').connect();
 try{
  await client.query('BEGIN');
  assert.equal((await client.query('SELECT id FROM services')).rowCount,0);
  await client.query("SELECT set_config('booking.tenant_id',$1,true)",[f.t]);
  assert.deepEqual((await client.query('SELECT id FROM services')).rows.map(x=>x.id),[f.s]);
  assert.equal((await client.query('SELECT id FROM services WHERE tenant_id=$1',[g.t])).rowCount,0);
  assert.equal((await client.query("UPDATE services SET name='foreign' WHERE tenant_id=$1",[g.t])).rowCount,0);
  await client.query('SAVEPOINT foreign_insert');
  await assert.rejects(()=>client.query("INSERT INTO resources(tenant_id,name,kind,capacity) VALUES($1,'Foreign','exclusive',1)",[g.t]),e=>e.code==='42501');
  await client.query('ROLLBACK TO SAVEPOINT foreign_insert');
  await client.query('COMMIT');
  assert.equal((await client.query('SELECT id FROM services')).rowCount,0);
 }finally{await client.query('ROLLBACK');client.release();}
 const {tx,tenantScope}=await import('../../src/server/db.mjs');
 await assert.rejects(()=>tx(async c=>{await tenantScope(c,f.t);await tenantScope(c,g.t);}),e=>e.status===403);
});
test('foreign service from another tenant and stale prices are rejected',async()=>{const f=await fixture(),g=await fixture();await assert.rejects(()=>availability(f.slug,{...f.range,serviceId:g.s}));const x=await request(f);await business('UPDATE services SET price=20000 WHERE tenant_id=$1 AND id=$2',[f.t,f.s]);await assert.rejects(()=>createBooking(f.slug,x),e=>e.status===409);});
test('private booking resolver exposes only the exact identifiers, not unscoped booking rows',async()=>{
 const f=await fixture(),g=await fixture();
 const b=await createBooking(f.slug,await request(f));
 const {digest}=await import('../../src/server/auth.mjs');
 const {publicTx:tx,tenantScope}=await import('../../src/server/db.mjs');
 const hash=digest(b.token);
 await tx(async c=>{
  assert.equal((await c.query('SELECT id FROM bookings WHERE private_token_hash=$1',[hash])).rowCount,0);
  assert.deepEqual((await c.query('SELECT * FROM public.resolve_private_booking($1)',[hash])).rows,[{tenant_id:f.t,id:b.id}]);
  assert.equal((await c.query('SELECT * FROM public.resolve_private_booking($1)',['invalid'])).rowCount,0);
  assert.equal((await c.query('SELECT * FROM public.resolve_private_booking($1)',[digest(randomUUID())])).rowCount,0);
  await tenantScope(c,g.t);
  assert.equal((await c.query('SELECT * FROM public.resolve_private_booking($1)',[hash])).rowCount,0);
 });
 assert.equal((await status(b.token)).id,b.id);
});
test('runtime readiness uses the actual restricted PostgreSQL role',async()=>{
 assert.equal(await runtimeRoleReady(),true);
 const {rows:[grants]}=await q(`SELECT has_table_privilege(current_user,'public.ledger','UPDATE,DELETE,TRUNCATE,TRIGGER') AS ledger,
 has_table_privilege(current_user,'public.audit_events','UPDATE,DELETE,TRUNCATE,TRIGGER') AS audit`);
 assert.deepEqual(grants,{ledger:false,audit:false});
});
test('migration history exists and runtime cannot mutate it',async()=>{
 const result=await q(`SELECT count(*)::int AS applied,
 has_table_privilege(current_user,'public.schema_migrations','SELECT') AS can_read,
 has_table_privilege(current_user,'public.schema_migrations','INSERT') AS can_insert,
 has_table_privilege(current_user,'public.schema_migrations','UPDATE') AS can_update,
 has_table_privilege(current_user,'public.schema_migrations','DELETE') AS can_delete,
 has_table_privilege(current_user,'public.schema_migrations','TRUNCATE') AS can_truncate,
 has_table_privilege(current_user,'public.schema_migrations','TRIGGER') AS can_trigger,
 has_table_privilege(current_user,'public.schema_migrations','REFERENCES') AS can_reference
 FROM public.schema_migrations`);
 const row=result.rows[0];assert.ok(row.applied>=9);assert.equal(row.can_read,true);
 for(const key of ['can_insert','can_update','can_delete','can_truncate','can_trigger','can_reference'])assert.equal(row[key],false,key);
});
test('admin password change revokes old sessions and verifies the old password',async()=>{
 const {login,session,hashPassword,changeAdminPassword}=await import('../../src/server/auth.mjs');
 const username='admin-'+randomUUID(), password='original test password', next='replacement test password';
 await q("INSERT INTO accounts(username,password_hash,role) VALUES($1,$2,'admin')",[username,await hashPassword(password)]);
 const first=await login(username,password,'admin'),second=await login(username,password,'admin'),actor=await session(first.raw,['admin']);
 await assert.rejects(()=>changeAdminPassword(first.raw,actor,'incorrect',next),e=>e.status===400);
 const fresh=await changeAdminPassword(first.raw,actor,password,next);
 for(const raw of [first.raw,second.raw])await assert.rejects(()=>session(raw,['admin']),e=>e.status===401);
 await session(fresh,['admin']);
 await assert.rejects(()=>login(username,password,'admin'),e=>e.status===401);
 await login(username,next,'admin');
});
async function accountFor(tenant,role='owner'){
 const {login,session,hashPassword}=await import('../../src/server/auth.mjs');
 const username='workspace-'+randomUUID(),password='workspace fixture password';
 await q('INSERT INTO accounts(tenant_id,username,password_hash,role) VALUES($1,$2,$3,$4)',[tenant,username,await hashPassword(password),role]);
 const loginResult=await login(username,password,role==='admin'?'admin':'customer');return {username,raw:loginResult.raw,actor:await session(loginResult.raw,[role])};
}
test('profile changes cannot invalidate an active scheduled session',async()=>{
 const f=await fixture('shared'),owner=await accountFor(f.t);
 const {catalogCommand}=await import('../../src/server/catalog.mjs');
 const {deactivateSession}=await import('../../src/server/engine.mjs');
 const {localParts}=await import('../../src/domain/availability.mjs');
 const local=localParts(Date.parse(f.range.start),'Asia/Jakarta');
 const next={...config,slug:f.slug,name:'Fixture',timezone:'Asia/Jakarta',description:'',address:'',contact:'',maps:'',accent:'#7856b8',schedule:[{day:(local.day+3)%7,start:540,end:600}]};
 await assert.rejects(()=>catalogCommand(owner.actor,{action:'profile',data:next}),e=>e.status===409&&/berbenturan dengan sesi/.test(e.message));
 await deactivateSession(owner.actor,f.range.sessionId);
 await catalogCommand(owner.actor,{action:'profile',data:next});
 assert.deepEqual((await q('SELECT config FROM tenants WHERE id=$1',[f.t])).rows[0].config.schedule,next.schedule);
});
test('public catalog exposes only business closure intervals and blocks booking',async()=>{
 const f=await fixture(),g=await fixture(),owner=await accountFor(f.t);
 const {catalogCommand}=await import('../../src/server/catalog.mjs');
 const {publicCatalog}=await import('../../src/server/public.mjs');
 const {isClosedDate}=await import('../../src/domain/public-booking-slots.mjs');
 const {allDayRange}=await import('../../src/domain/operating-calendar.mjs');
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now()+2*86400000);
 const closure=allDayRange(date,'Asia/Jakarta');
 await catalogCommand(owner.actor,{action:'block',data:{resourceId:null,...closure,reason:'Private reason'}});
 await business("INSERT INTO blocks(tenant_id,starts_at,ends_at,reason) VALUES($1,$2,$3,'Foreign private')",[g.t,closure.start,closure.end]);
 const r=(await business('SELECT id FROM resources WHERE tenant_id=$1 LIMIT 1',[f.t])).rows[0];
 await catalogCommand(owner.actor,{action:'block',data:{resourceId:r.id,start:f.range.start,end:f.range.end,reason:'Facility private'}});
 const data=await publicCatalog(f.slug);
 for(const actor of [owner.actor,(await accountFor(f.t,'staff')).actor]){
  const operator=await publicCatalog(null,actor);
  assert.equal(operator.tenant.slug,f.slug);
  assert.deepEqual(operator.services,data.services);
 }
 assert.equal(data.tenant.closures.length,1);
 assert.deepEqual(Object.keys(data.tenant.closures[0]).sort(),['ends_at','starts_at']);
 assert.ok(isClosedDate(date,data.tenant));
 await assert.rejects(()=>availability(f.slug,{...f.range,start:new Date(Date.parse(closure.start)+3600000).toISOString(),end:new Date(Date.parse(closure.start)+7200000).toISOString()}),e=>e.status===409);
 await catalogCommand(owner.actor,{action:'publication',state:'paused'});
 assert.equal((await publicCatalog(f.slug)).accepting,false);
});
test('owner initial credentials are restricted, expire and cannot be reused',async()=>{
 const f=await fixture();
 const {login,session,hashPassword,changePassword}=await import('../../src/server/auth.mjs');
 const username='first-'+randomUUID(),password='temporary-'+randomUUID(),next='permanent-'+randomUUID();
 const account=(await q("INSERT INTO accounts(tenant_id,username,password_hash,role,must_change_password,temporary_password_expires_at) VALUES($1,$2,$3,'owner',true,now()+interval '24 hours') RETURNING id",[f.t,username,await hashPassword(password)])).rows[0];
 const first=await login(username,password),second=await login(username,password);
 await assert.rejects(()=>session(first.raw,['owner']),e=>e.status===403);
 const actor=await session(first.raw,['owner'],true);assert.equal(actor.must_change_password,true);
 await assert.rejects(()=>changePassword(first.raw,actor,'',password),e=>e.status===400);
 const fresh=await changePassword(first.raw,actor,'',next);
 assert.equal(fresh,null);
 for(const raw of [first.raw,second.raw])await assert.rejects(()=>session(raw,['owner']),e=>e.status===401);
 await assert.rejects(()=>login(username,password),e=>e.status===401);
 const again=await login(username,next);
 await q("UPDATE accounts SET must_change_password=true,temporary_password_expires_at=now()-interval '1 second' WHERE id=$1",[account.id]);
 await assert.rejects(()=>session(again.raw,['owner'],true),e=>e.status===401);
 await assert.rejects(()=>login(username,next),e=>e.status===401);
});
test('owner setup and reset preserve subscription state and serialize token use',async t=>{
 const {adminCommand,adminList}=await import('../../src/server/admin.mjs');
 const {login,session,hashPassword}=await import('../../src/server/auth.mjs');
 const {passwordRecovery}=await import('../../src/server/recovery.mjs');
 const {hashToken,openToken}=await import('../../src/shared/password-email/index.mjs');
 const admin=await accountFor(null,'admin');
 const email='recovery+'+randomUUID()+'@example.test',name='Recovery '+randomUUID();
 const create={action:'create_owner',name,username:' '+email.toUpperCase()+' '};
 const key=process.env.SMTP_OUTBOX_KEY;
 delete process.env.SMTP_OUTBOX_KEY;
 try{await assert.rejects(()=>adminCommand(admin.actor,create),/INVALID_OUTBOX_KEY/);}
 finally{process.env.SMTP_OUTBOX_KEY=key;}
 assert.equal((await q('SELECT id FROM tenants WHERE name=$1',[name])).rowCount,0);
 const tenant=await adminCommand(admin.actor,create);
 assert.deepEqual(Object.keys(tenant).sort(),['email','id']);
 assert.equal(tenant.email,email);
 await assert.rejects(()=>adminCommand(admin.actor,create),e=>e.code==='23505');
 const owner=(await q('SELECT id,password_setup_pending FROM accounts WHERE username=$1',[email])).rows[0];
 // Prevent a failed assertion from leaking a queued message to later outbox worker tests.
 t.after(async()=>{await q('DELETE FROM customer_password_tokens WHERE account_id=$1',[owner.id]);});
 assert.equal(owner.password_setup_pending,true);
 const seeded='provable credential before setup';
 await q('UPDATE accounts SET password_hash=$2 WHERE id=$1',[owner.id,await hashPassword(seeded)]);
 await assert.rejects(()=>login(email,seeded),e=>e.status===401);
 assert.equal((await q('SELECT expires_at FROM tenants WHERE id=$1',[tenant.id])).rows[0].expires_at,null);

 async function latest(purpose){
  const row=(await q(`SELECT t.id,t.token_hash,t.issued_at,t.expires_at,o.payload,o.status
   FROM customer_password_tokens t JOIN customer_password_outbox o ON o.id=t.id
   WHERE t.account_id=$1 AND t.purpose=$2 ORDER BY t.issued_at DESC LIMIT 1`,[owner.id,purpose])).rows[0];
  const raw=openToken(row.payload,key,{product:'booking',purpose,accountId:owner.id,jobId:row.id,email,expiresAt:row.expires_at});
  assert.notEqual(raw,row.token_hash);
  assert.equal(hashToken(raw),row.token_hash);
  return {row,raw};
 }
 async function age(){await q("UPDATE customer_password_tokens SET issued_at=issued_at-interval '61 seconds' WHERE account_id=$1",[owner.id]);}
 const setup=await latest('setup');
 assert.equal((setup.row.expires_at-setup.row.issued_at)/1000,86400);
 assert.deepEqual((await adminList()).tenants.find(row=>row.id===tenant.id).delivery,{purpose:'setup',status:'queued',label:'Menunggu pengaturan',smtpLabel:'Menunggu pengiriman'});
 const resend={action:'resend_setup',tenantId:tenant.id,email};
 await assert.rejects(()=>adminCommand(admin.actor,resend),e=>e.status===429);
 await assert.rejects(()=>adminCommand(admin.actor,{...resend,email:'wrong@example.test'}),e=>e.status===409);
 await age();
 assert.deepEqual(await adminCommand(admin.actor,resend),{ok:true});
 assert.deepEqual((await q('SELECT status,payload FROM customer_password_outbox WHERE id=$1',[setup.row.id])).rows[0],{status:'expired',payload:null});
 const retry=await latest('setup');
 const password='new personal fixture password';
 assert.equal(await passwordRecovery.consume(setup.raw,password,'setup-ip'),'invalid');
 assert.deepEqual((await Promise.all([passwordRecovery.consume(retry.raw,password,'setup-ip'),passwordRecovery.consume(retry.raw,password,'setup-ip')])).sort(),['changed','invalid']);
 assert.deepEqual((await adminList()).tenants.find(row=>row.id===tenant.id).delivery,{purpose:'setup',status:'completed',label:'Sudah diatur',smtpLabel:'Kedaluwarsa'});
 const first=await login(email,password),second=await login(email,password);
 await session(first.raw,['owner']);await session(second.raw,['owner']);
 const expired=new Date(Date.now()-3600000);
 await q("UPDATE tenants SET expires_at=$2,suspension='limited' WHERE id=$1",[tenant.id,expired]);

 assert.equal(await passwordRecovery.request('unknown@example.test','reset-ip'),undefined);
 assert.equal(await passwordRecovery.request(email.toUpperCase(),'reset-ip'),undefined);
 const reset=await latest('reset');
 assert.equal((reset.row.expires_at-reset.row.issued_at)/1000,1800);
 assert.deepEqual((await adminList()).tenants.find(row=>row.id===tenant.id).delivery,{purpose:'reset',status:'queued',label:'Menunggu reset',smtpLabel:'Menunggu pengiriman'});
 const resendReset={action:'resend_reset',tenantId:tenant.id,email};
 await assert.rejects(()=>adminCommand(admin.actor,resendReset),e=>e.status===429);
 await age();
 assert.deepEqual(await adminCommand(admin.actor,resendReset),{ok:true});
 const final=await latest('reset');
 await session(first.raw,['owner']);
 assert.equal(await passwordRecovery.consume(reset.raw,'another fixture password','reset-ip'),'invalid');
 assert.equal(await passwordRecovery.consume(final.raw,'replacement fixture password','reset-ip'),'changed');
 assert.equal(await passwordRecovery.consume(final.raw,'replacement fixture password','reset-ip'),'invalid');
 assert.deepEqual((await adminList()).tenants.find(row=>row.id===tenant.id).delivery,{purpose:'reset',status:'completed',label:'Kata sandi diperbarui',smtpLabel:'Kedaluwarsa'});
 await assert.rejects(()=>adminCommand(admin.actor,resendReset),e=>e.status===409);
 for(const raw of [first.raw,second.raw])await assert.rejects(()=>session(raw,['owner']),e=>e.status===401);
 await assert.rejects(()=>login(email,password),e=>e.status===401);
 await login(email,'replacement fixture password');
 assert.deepEqual((await q('SELECT expires_at,suspension FROM tenants WHERE id=$1',[tenant.id])).rows[0],{expires_at:expired,suspension:'limited'});
});

async function emailChangeToken(accountId,email){
 const {openToken}=await import('../../src/shared/password-email/index.mjs');
 const {rows:[job]}=await q(`SELECT t.id,t.issued_at,t.expires_at,o.payload FROM customer_password_tokens t JOIN customer_password_outbox o USING(id)
  WHERE t.account_id=$1 AND t.revoked_at IS NULL AND t.consumed_at IS NULL AND t.purpose='email-change'`,[accountId]);
 assert.equal((job.expires_at-job.issued_at)/1000,1800);
 return openToken(job.payload,process.env.SMTP_OUTBOX_KEY,{product:'booking',purpose:'email-change',accountId,jobId:job.id,email,expiresAt:job.expires_at});
}

test('email confirmation preserves account and credentials and sends an independent security notice',async()=>{
 const {adminCommand,adminList}=await import('../../src/server/admin.mjs');
 const {login,session}=await import('../../src/server/auth.mjs');
 const {passwordRecovery}=await import('../../src/server/recovery.mjs');
 const {openToken}=await import('../../src/shared/password-email/index.mjs');
 const f=await fixture(),admin=await accountFor(null,'admin'),owner=await accountFor(f.t);
 const oldEmail='old+'+randomUUID()+'@example.test',email='new+'+randomUUID()+'@example.test',password='workspace fixture password';
 await q('UPDATE accounts SET username=$2 WHERE id=$1',[owner.actor.id,oldEmail]);
 const account=()=>q('SELECT id,username,password_hash,password_setup_pending FROM accounts WHERE id=$1',[owner.actor.id]).then(({rows})=>rows[0]);
 const before=await account();
 const oldSession=await login(oldEmail,password);
 const oldTenant=(await q('SELECT expires_at,suspension FROM tenants WHERE id=$1',[f.t])).rows[0];
 await passwordRecovery.request(oldEmail,'email-change-request-ip');
 const oldJob=(await q(`SELECT t.id,t.expires_at,o.payload FROM customer_password_tokens t JOIN customer_password_outbox o USING(id)
  WHERE t.account_id=$1 AND t.revoked_at IS NULL`,[owner.actor.id])).rows[0];
 const oldToken=openToken(oldJob.payload,process.env.SMTP_OUTBOX_KEY,{product:'booking',purpose:'reset',accountId:owner.actor.id,jobId:oldJob.id,email:oldEmail,expiresAt:oldJob.expires_at});
 const command={action:'change_owner_email',tenantId:f.t,username:oldEmail,email};
 await assert.rejects(()=>adminCommand(owner.actor,command),e=>e.status===403);
 await adminCommand(admin.actor,command);
 assert.equal((await adminList()).tenants.find(row=>row.id===f.t).emailChange.status,'pending');
 assert.deepEqual(await account(),before);
 await session(oldSession.raw,['owner']);
 await login(oldEmail,password);
 await assert.rejects(()=>login(email,password),e=>e.status===401);
 const confirmation=await emailChangeToken(owner.actor.id,email);
 assert.deepEqual((await Promise.all([passwordRecovery.confirmEmailChange(confirmation,'confirm-ip'),
  passwordRecovery.confirmEmailChange(confirmation,'confirm-ip')])).sort(),['changed','invalid']);
 assert.equal((await adminList()).tenants.find(row=>row.id===f.t).emailChange.status,'confirmed');
 await assert.rejects(()=>session(oldSession.raw,['owner']),e=>e.status===401);
 await session(admin.raw,['admin']);
 await assert.rejects(()=>login(oldEmail,password),e=>e.status===401);
 assert.equal(await passwordRecovery.consume(oldToken,'replacement fixture password','email-change-consume-ip'),'invalid');
 assert.deepEqual(await account(),{...before,username:email});
 assert.deepEqual((await q('SELECT expires_at,suspension FROM tenants WHERE id=$1',[f.t])).rows[0],oldTenant);
 const next=await login(email,password);
 assert.equal((await session(next.raw,['owner'])).id,owner.actor.id);
 const notice=(await q('SELECT id,payload,status FROM customer_email_change_notices WHERE account_id=$1',[owner.actor.id])).rows[0];
 assert.equal(notice.status,'queued');
 assert.ok(!notice.payload.includes(oldEmail));
 const messages=[];
 assert.equal(await passwordRecovery.deliverNoticeNext({async send(message){messages.push(message);return {status:'accepted'};}}),true);
 assert.equal(messages[0].to,oldEmail);
 assert.ok(!messages[0].text.includes(email)&&!messages[0].text.includes(confirmation));
 assert.deepEqual((await q('SELECT status,payload FROM customer_email_change_notices WHERE id=$1',[notice.id])).rows[0],{status:'accepted',payload:null});
});

test('legacy email conversion preserves the owner and rejects operational recovery',async()=>{
 const {adminCommand}=await import('../../src/server/admin.mjs');
 const {login,session,hashPassword}=await import('../../src/server/auth.mjs');
 const {passwordRecovery}=await import('../../src/server/recovery.mjs');
 const f=await fixture(),admin=await accountFor(null,'admin'),owner=await accountFor(f.t);
 const email='legacy+'+randomUUID()+'@example.test',staffEmail='staff+'+randomUUID()+'@example.test',adminEmail='admin+'+randomUUID()+'@example.test';
 const unaffected=await accountFor((await fixture()).t);
 const {rows:[operator]}=await q("INSERT INTO accounts(tenant_id,username,password_hash,role) VALUES($1,$2,$3,'staff') RETURNING id",[f.t,staffEmail,await hashPassword('workspace fixture password')]);
 await q("UPDATE accounts SET username=$2 WHERE id=$1",[admin.actor.id,adminEmail]);
 const change={action:'migrate_owner_email',tenantId:f.t,username:owner.username,email};
 await assert.rejects(()=>adminCommand(owner.actor,change),e=>e.status===403);
 await assert.rejects(()=>adminCommand(admin.actor,{...change,email:staffEmail}),e=>e.status===409);
 await adminCommand(admin.actor,change);
 await session(owner.raw,['owner']);
 const token=await emailChangeToken(owner.actor.id,email);
 assert.equal(await passwordRecovery.confirmEmailChange(token,'legacy-confirm-ip'),'changed');
 await session(unaffected.raw,['owner']);
 await assert.rejects(()=>session(owner.raw,['owner']),e=>e.status===401);
 await assert.rejects(()=>login(owner.username,'workspace fixture password'),e=>e.status===401);
 const next=await login(email,'workspace fixture password');
 assert.equal((await session(next.raw,['owner'])).id,owner.actor.id);
 await q("UPDATE tenants SET suspension='blocked' WHERE id=$1",[f.t]);
 for(const identity of [email,staffEmail,adminEmail])assert.equal(await passwordRecovery.request(identity,'exclusion-ip'),undefined);
 assert.equal((await q("SELECT id FROM customer_password_tokens WHERE purpose<>'email-change' AND account_id=ANY($1::uuid[])",[[owner.actor.id,operator.id,admin.actor.id]])).rowCount,0);
});
test('reservation summary is tenant scoped and independent of page offset',async()=>{
 const f=await fixture(),g=await fixture();await createBooking(f.slug,await request(f));await createBooking(g.slug,await request(g));
 const {actor}=await accountFor(f.t);const {listBookings}=await import('../../src/server/operator.mjs');
 const filter={from:f.range.start,to:f.range.end,search:'',status:'',serviceId:null,resourceId:null,page:0};
 const first=await listBookings(actor,filter),second=await listBookings(actor,{...filter,page:1});
 assert.equal(first.items.length,1);assert.equal(first.summary.total,1);assert.equal(second.items.length,0);assert.deepEqual(second.summary,first.summary);
 assert.equal((await listBookings(actor,{...filter,search:'not-found'})).summary.total,0);
});
test('owner staff reset revokes sessions and rejects foreign tenant staff',async()=>{
 const f=await fixture(),g=await fixture(),owner=await accountFor(f.t),staff=await accountFor(f.t,'staff'),foreign=await accountFor(g.t,'staff');
 const {catalogCommand}=await import('../../src/server/catalog.mjs');const {session,login}=await import('../../src/server/auth.mjs');
 await assert.rejects(()=>catalogCommand(owner.actor,{action:'staff_reset',id:foreign.actor.id}),e=>e.status===404);
 await assert.rejects(()=>catalogCommand(owner.actor,{action:'staff_reset',id:staff.actor.id,password:'manual override forbidden'}),e=>e.status===400);
 const {credential:password}=await catalogCommand(owner.actor,{action:'staff_reset',id:staff.actor.id});
 assert.match(password,/^[0-9a-f]{64}$/);
 await assert.rejects(()=>session(staff.raw,['staff']),e=>e.status===401);
 await login(staff.username,password);await session(foreign.raw,['staff']);
});
test('owner asset preview rejects foreign QRIS and staff roles',async()=>{
 const f=await fixture(),g=await fixture(),owner=await accountFor(f.t),staff=await accountFor(f.t,'staff');
 const {ownerAsset}=await import('../../src/server/assets.mjs');
 const id=(await business("INSERT INTO media_assets(tenant_id,purpose,object_key) VALUES($1,'qris',$2) RETURNING id",[g.t,g.t+'/fixture.webp'])).rows[0].id;
 await assert.rejects(()=>ownerAsset(owner.actor,id),e=>e.status===404);
 await assert.rejects(()=>ownerAsset(staff.actor,id),e=>e.status===403);
});
test('QRIS replacement keeps historical image and refuses preview of unreferenced old QRIS',async()=>{
 const f=await fixture(),owner=await accountFor(f.t);
 const {catalogCommand}=await import('../../src/server/catalog.mjs');const {ownerAsset}=await import('../../src/server/assets.mjs');
 const media=await business("INSERT INTO media_assets(tenant_id,purpose,object_key) VALUES($1,'qris',$2),($1,'qris',$3) RETURNING id",[f.t,f.t+'/old.webp',f.t+'/new.webp']);
 const [old,next]=media.rows.map(r=>r.id);
 const details=qrAssetId=>({accountName:'Fixture merchant',bank:'',accountNumber:'',qrAssetId});
 await catalogCommand(owner.actor,{action:'payment_method',data:{kind:'qris',label:'QRIS fixture',details:details(old)}});
 const method=(await business("SELECT id FROM payment_methods WHERE tenant_id=$1 AND kind='qris'",[f.t])).rows[0].id;
 await catalogCommand(owner.actor,{action:'payment_method',data:{id:method,kind:'qris',label:'QRIS fixture',details:details(next)}});
 const row=(await business('SELECT details FROM payment_methods WHERE tenant_id=$1 AND id=$2',[f.t,method])).rows[0];
 assert.equal(row.details.qrAssetId,next);
 assert.equal((await business('SELECT active FROM media_assets WHERE tenant_id=$1 AND id=$2',[f.t,old])).rows[0].active,true);
 await assert.rejects(()=>ownerAsset(owner.actor,old),e=>e.status===404);
});
test('weekly schedule calendar scopes overlapping historical records by tenant and validates dates',async()=>{
 const f=await fixture(),g=await fixture(),owner=await accountFor(f.t);
 const {catalogCalendar}=await import('../../src/server/catalog.mjs');
 const start='2026-12-01T15:00:00Z',end='2026-12-01T19:00:00Z';
 await business("INSERT INTO blocks(tenant_id,starts_at,ends_at,reason) VALUES($1,$2,$3,'Own')",[f.t,start,end]);
 await business("INSERT INTO blocks(tenant_id,starts_at,ends_at,reason) VALUES($1,$2,$3,'Foreign')",[g.t,start,end]);
 const result=await catalogCalendar(owner.actor,'2026-12-01','blocks');assert.equal(result.entries.length,1);assert.equal(result.entries[0].reason,'Own');
 await assert.rejects(()=>catalogCalendar(owner.actor,'2026-02-31','blocks'),e=>e.status===400);
});
test.after(async()=>{await Promise.all([dbAdmin.end(),tenantFixture.end(),closePools()]);});


test('guard blocks last required resource and warns if an alternative exists',async()=>{
 const f=await fixture(),owner=await accountFor(f.t),foreign=await fixture();
 const {catalogCommand}=await import('../../src/server/catalog.mjs');
 const id=(await business('SELECT id FROM resources WHERE tenant_id=$1',[f.t])).rows[0].id;
 const cmd={action:'master_state',data:{kind:'resource',id,operation:'deactivate'}};
 const impact=await catalogCommand(owner.actor,cmd,true);assert.equal(impact.decision,'BLOCK');assert.equal(impact.facts.find(x=>x.label==='Layanan kehilangan sumber daya wajib').count,1);
 await assert.rejects(()=>catalogCommand(owner.actor,cmd),e=>e.status===409);
 const other=(await business("INSERT INTO resources(tenant_id,name,kind,capacity) VALUES($1,'Alternate','exclusive',1) RETURNING id",[f.t])).rows[0].id;
 await business("INSERT INTO service_resources(tenant_id,service_id,resource_id,group_key,selection) VALUES($1,$2,$3,'main','auto')",[f.t,f.s,other]);
 assert.equal((await catalogCommand(owner.actor,cmd,true)).decision,'WARN');
 const booking=await createBooking(f.slug,await request(f));assert.ok(booking.id);
 const allocated=(await business('SELECT resource_id FROM allocations WHERE tenant_id=$1 AND booking_id=$2',[f.t,booking.id])).rows[0].resource_id;
 await assert.rejects(()=>catalogCommand(owner.actor,{...cmd,data:{...cmd.data,id:allocated}}),e=>e.status===409);
 const foreignId=(await business('SELECT id FROM resources WHERE tenant_id=$1',[foreign.t])).rows[0].id;
 await assert.rejects(()=>catalogCommand(owner.actor,{...cmd,data:{...cmd.data,id:foreignId}},true),e=>e.status===404);
});
test('last required payment method is protected and preview does not change it',async()=>{
 const f=await fixture(),owner=await accountFor(f.t);const {catalogCommand}=await import('../../src/server/catalog.mjs');
 await business("UPDATE services SET payment_mode='prepaid' WHERE tenant_id=$1",[f.t]);
 const m=(await business("INSERT INTO payment_methods(tenant_id,kind,label,details) VALUES($1,'bank','Bank',$2) RETURNING id",[f.t,JSON.stringify({bank:'Bank',accountName:'Fixture',accountNumber:'123'})])).rows[0].id;
 const cmd={action:'master_state',data:{kind:'method',id:m,operation:'deactivate'}};
 assert.equal((await catalogCommand(owner.actor,cmd,true)).decision,'BLOCK');
 await assert.rejects(()=>catalogCommand(owner.actor,cmd),e=>e.status===409);
 assert.equal((await business('SELECT active FROM payment_methods WHERE tenant_id=$1 AND id=$2',[f.t,m])).rows[0].active,true);
});
test('admin cannot block tenant with active booking; limited remains available',async()=>{
 const f=await fixture(),admin=await accountFor(null,'admin'),b=await createBooking(f.slug,await request(f));const {adminCommand}=await import('../../src/server/admin.mjs');
 const cmd={action:'suspend',tenantId:f.t,state:'blocked',reason:'Fixture'};
 assert.equal((await adminCommand(admin.actor,cmd,true)).decision,'BLOCK');
 await assert.rejects(()=>adminCommand(admin.actor,cmd),e=>e.status===409);
 await adminCommand(admin.actor,{...cmd,state:'limited'});
 assert.equal((await status(b.token)).id,b.id);
});

test('guard previews schedule conflicts and prevents the last live service from being disabled',async()=>{
 const f=await fixture(),owner=await accountFor(f.t),b=await createBooking(f.slug,await request(f));const {catalogCommand}=await import('../../src/server/catalog.mjs');
 const cmd={action:'block',data:{resourceId:null,start:f.range.start,end:f.range.end,reason:'Conflict'}};
 const impact=await catalogCommand(owner.actor,cmd,true);assert.equal(impact.decision,'BLOCK');assert.equal(impact.facts.find(x=>x.label==='Reservasi berbenturan').count,1);
 await assert.rejects(()=>catalogCommand(owner.actor,cmd),e=>e.status===409);
 const g=await fixture(),other=await accountFor(g.t);
 const service={action:'master_state',data:{kind:'service',id:g.s,operation:'deactivate'}};
 assert.equal((await catalogCommand(other.actor,service,true)).decision,'BLOCK');
 await catalogCommand(other.actor,{action:'publication',state:'paused'});
 assert.equal((await catalogCommand(other.actor,service,true)).decision,'ALLOW');
 assert.ok(b.id);
});

test('payment continuity must be confirmed before changing a method used by active bookings',async()=>{
 const f=await fixture(),owner=await accountFor(f.t);const {catalogCommand}=await import('../../src/server/catalog.mjs');
 await business("UPDATE services SET payment_mode='prepaid' WHERE tenant_id=$1",[f.t]);
 const details={bank:'Bank',accountName:'Fixture',accountNumber:'123'};
 const m=(await business("INSERT INTO payment_methods(tenant_id,kind,label,details) VALUES($1,'bank','Bank',$2) RETURNING id",[f.t,JSON.stringify(details)])).rows[0].id;
 const b=await createBooking(f.slug,{...await request(f),methodId:m});
 const cmd={action:'payment_method',data:{id:m,kind:'bank',label:'Bank',details:{...details,accountNumber:'456'}}};
 const impact=await catalogCommand(owner.actor,cmd,true);assert.equal(impact.decision,'WARN');assert.equal(impact.requiresPaymentContinuity,true);
 await assert.rejects(()=>catalogCommand(owner.actor,cmd),e=>e.status===409);
 await catalogCommand(owner.actor,{...cmd,confirmPreviousPayment:true});
 assert.equal((await status(b.token)).method.details.accountNumber,'123');
});
test('package retirement reports current subscription count without removing entitlement',async()=>{
 const f=await fixture(),admin=await accountFor(null,'admin');const {adminCommand}=await import('../../src/server/admin.mjs');
 const plan=await adminCommand(admin.actor,{action:'create_package',name:'Fixture plan',description:'',price:1000,durationDays:30});
 const prior=(await q('SELECT expires_at FROM tenants WHERE id=$1',[f.t])).rows[0].expires_at;
 await adminCommand(admin.actor,{action:'renew',tenantId:f.t,packageId:plan.id,reference:'fixture-'+randomUUID(),expectedEnd:new Date(prior).toISOString()});
 const cmd={action:'update_package',id:plan.id,name:'Fixture plan',description:'',price:1000,durationDays:30,active:false};
 const impact=await adminCommand(admin.actor,cmd,true);assert.equal(impact.decision,'WARN');
 assert.equal(impact.facts.find(x=>x.label==='Pelanggan dengan langganan berjalan atau terjadwal').count,1);
 const before=(await q('SELECT expires_at FROM tenants WHERE id=$1',[f.t])).rows[0].expires_at;
 await adminCommand(admin.actor,cmd);
 assert.deepEqual((await q('SELECT expires_at FROM tenants WHERE id=$1',[f.t])).rows[0].expires_at,before);
});

test('manual slot previews are scoped and report actual allocation conflicts',async()=>{
 const f=await fixture(),owner=await accountFor(f.t),foreign=await fixture();
 const {manualSlots}=await import('../../src/server/engine.mjs');
 const [before]=await manualSlots(owner.actor,[f.range]);assert.equal(before.available,true);assert.ok(before.quoteHash);
 await createBooking(f.slug,await request(f));
 const [after,other]=await manualSlots(owner.actor,[f.range,foreign.range]);assert.equal(after.available,false);assert.equal(other.available,false);
 await assert.rejects(()=>manualSlots(owner.actor,Array(13).fill(f.range)),e=>e.status===400);
});

test('reconciliation is tenant isolated, idempotent and retains history',async()=>{
 const f=await fixture(),other=await fixture(),b=await createBooking(f.slug,await request(f)),foreign=await createBooking(other.slug,await request(other));
 const {tx,tenantLock}=await import('../../src/server/db.mjs');
 const {reconcileTenant}=await import('../../src/server/reconcile.mjs');
 for(const [tenant,id] of [[f.t,b.id],[other.t,foreign.id]]){
  await business("UPDATE bookings SET starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' WHERE tenant_id=$1 AND id=$2",[tenant,id]);
  await business("UPDATE allocations SET starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' WHERE tenant_id=$1 AND booking_id=$2",[tenant,id]);
 }
 const run=()=>tx(async c=>reconcileTenant(c,await tenantLock(c,f.t)));
 await Promise.all([run(),run()]);
 assert.equal((await business('SELECT status FROM bookings WHERE tenant_id=$1 AND id=$2',[f.t,b.id])).rows[0].status,'no_show');
 assert.equal((await business('SELECT status FROM bookings WHERE tenant_id=$1 AND id=$2',[other.t,foreign.id])).rows[0].status,'confirmed');
 const allocations=(await business('SELECT active FROM allocations WHERE tenant_id=$1 AND booking_id=$2',[f.t,b.id])).rows;
 assert.ok(allocations.length);assert.ok(allocations.every(a=>!a.active));
 assert.equal((await business("SELECT count(*)::int n FROM audit_events WHERE tenant_id=$1 AND entity_id=$2 AND action='no_show'",[f.t,b.id])).rows[0].n,1);
});
test('automatic completion requires snapshot opt-in, check-in and actual settlement',async()=>{
 const f=await fixture(),g=await fixture();
 const {tx,tenantLock}=await import('../../src/server/db.mjs');
 const {reconcileTenant}=await import('../../src/server/reconcile.mjs');
 for(const [fixtureData,price] of [[f,0],[g,10000]]){
  await business("UPDATE services SET price=$3,config=jsonb_set(config,'{autoComplete}','true'::jsonb) WHERE tenant_id=$1 AND id=$2",[fixtureData.t,fixtureData.s,price]);
  const b=await createBooking(fixtureData.slug,await request(fixtureData));
  await business("UPDATE bookings SET status='checked_in',checked_in_at=now()-interval '2 hours',starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' WHERE tenant_id=$1 AND id=$2",[fixtureData.t,b.id]);
  await business("UPDATE allocations SET starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' WHERE tenant_id=$1 AND booking_id=$2",[fixtureData.t,b.id]);
  await tx(async c=>reconcileTenant(c,await tenantLock(c,fixtureData.t)));
  assert.equal((await business('SELECT status FROM bookings WHERE tenant_id=$1 AND id=$2',[fixtureData.t,b.id])).rows[0].status,price?'checked_in':'completed');
 }
});

test('pending cancellation cannot be replaced, bypassed, or resolved by a stale request',async()=>{
 const f=await fixture(),owner=await accountFor(f.t),b=await createBooking(f.slug,await request(f));
 const {publicCancel,lifecycleCommand}=await import('../../src/server/lifecycle.mjs');
 const seed=async reason=>(await business("INSERT INTO cancellation_requests(tenant_id,booking_id,reason,state) VALUES($1,$2,$3,'pending') RETURNING id",[f.t,b.id,reason])).rows[0].id;
 const first=await seed('Alasan awal');
 const repeats=await Promise.all([publicCancel(b.token,{reason:'Ulang 1'}),publicCancel(b.token,{reason:'Ulang 2'})]);
 for(const result of repeats)assert.deepEqual(result,{id:first,status:'pending',reason:'Alasan awal'});
 assert.equal((await status(b.token)).cancellations.length,1);
 await assert.rejects(()=>lifecycleCommand(owner.actor,{action:'cancel',bookingId:b.id,reason:'Lewati pengajuan',business:false}),e=>e.status===409);
 await lifecycleCommand(owner.actor,{action:'reject_cancel',bookingId:b.id,cancellationId:first,reason:'Ditolak'});
 const second=await seed('Pengajuan baru');
 await assert.rejects(()=>lifecycleCommand(owner.actor,{action:'approve_cancel',bookingId:b.id,cancellationId:first}),e=>e.status===409);
 await assert.rejects(()=>lifecycleCommand(owner.actor,{action:'reject_cancel',bookingId:b.id,cancellationId:first,reason:'Lama'}),e=>e.status===409);
 const result=await lifecycleCommand(owner.actor,{action:'approve_cancel',bookingId:b.id,cancellationId:second});
 assert.equal(result.status,'cancelled');
 const current=await status(b.token);
 assert.equal(current.status,'cancelled');assert.equal(current.cancellations.find(c=>c.id===first).state,'rejected');assert.equal(current.cancellations.find(c=>c.id===second).state,'approved');
});

test('public consent and cancellation policy are enforced using the booking snapshot',async()=>{const f=await fixture();await business("UPDATE services SET config=jsonb_set(config,'{cancellationEnabled}','false') WHERE tenant_id=$1 AND id=$2",[f.t,f.s]);const x=await request(f);await assert.rejects(()=>createBooking(f.slug,{...x,consent:false}),e=>e.status===400);const b=await createBooking(f.slug,x);await business("UPDATE services SET config=jsonb_set(config,'{cancellationEnabled}','true') WHERE tenant_id=$1 AND id=$2",[f.t,f.s]);const {publicCancel}=await import('../../src/server/lifecycle.mjs');await assert.rejects(()=>publicCancel(b.token,{reason:'Uji'}),e=>e.status===409);assert.equal((await status(b.token)).cancellationEnabled,false);});

test('automatic payment references, historical exceptional receipts and refund settlement are replay safe',async()=>{
 const f=await fixture(),owner=await accountFor(f.t),b=await createBooking(f.slug,await request(f));
 await business("UPDATE bookings SET snapshot=snapshot-'flowVersion' WHERE tenant_id=$1 AND id=$2",[f.t,b.id]);
 const {paymentCommand}=await import('../../src/server/payments.mjs');
 const {lifecycleCommand}=await import('../../src/server/lifecycle.mjs');
 const {receipt}=await import('../../src/server/report.mjs');
 const {saveRefundDestination}=await import('../../src/server/refund-destination.mjs');
 const settle={action:'onsite',bookingId:b.id,amount:10000,method:'cash'};
 const payments=await Promise.all([paymentCommand(owner.actor,settle),paymentCommand(owner.actor,settle)]);
 assert.equal(payments[0].ledgerId,payments[1].ledgerId);
 assert.equal((await status(b.token)).received,10000);
 await lifecycleCommand(owner.actor,{action:'cancel',bookingId:b.id,business:true,reason:'Usaha tutup'});
 const cancelled=await status(b.token),ob=cancelled.refunds.find(o=>o.state==='due');
 assert.equal(Number(ob.amount),10000);
 await saveRefundDestination(b.token,{bank:'Bank Uji',accountNumber:'1234567890',accountName:'Fixture'});
 assert.equal((await status(b.token)).refundDestination.bank,'Bank Uji');
 const evidence=async()=> (await business('INSERT INTO operator_evidence(tenant_id,booking_id,object_key,actor_id) VALUES($1,$2,$3,$4) RETURNING id',[f.t,b.id,f.t+'/'+randomUUID()+'.webp',owner.actor.id])).rows[0].id;
 const refund={action:'refund',bookingId:b.id,obligationId:ob.id,evidenceId:await evidence(),method:'bank'};
 const refunds=await Promise.all([paymentCommand(owner.actor,refund),paymentCommand(owner.actor,refund)]);
 assert.equal(refunds[0].ledgerId,refunds[1].ledgerId);
 assert.equal((await status(b.token)).refundDestination,null);
 assert.equal((await receipt(b.token,refunds[0].ledgerId)).documentKind,'refund');
 await assert.rejects(()=>saveRefundDestination(b.token,{bank:'Bank Uji',accountNumber:'1234567890',accountName:'Fixture'}),e=>e.status===409);
 const late={action:'late_receipt',bookingId:b.id,evidenceId:await evidence(),amount:2500,method:'bank',issue:'duplicate'};
 await assert.rejects(()=>paymentCommand(owner.actor,late),e=>e.status===410);
 const unchanged=await status(b.token);
 assert.equal(unchanged.status,'cancelled');assert.equal(unchanged.received,10000);assert.equal(unchanged.refunded,10000);assert.equal(unchanged.refunds.filter(o=>o.state==='due').length,0);
 // Seed a historical extra receipt and an outstanding refund, as recorded by the previous release.
 const reference='BOOKING-LATE_RECEIPT-'+late.evidenceId;
 const extra=(await business("INSERT INTO ledger(tenant_id,booking_id,kind,amount,method,evidence_id,reference,operator_id) VALUES($1,$2,'receipt',$3,$4,$5,$6,$7) RETURNING id",[f.t,b.id,late.amount,late.method,late.evidenceId,reference,owner.actor.id])).rows[0].id;
 const legacy=(await business("INSERT INTO refund_obligations(tenant_id,booking_id,amount,state,reason) VALUES($1,$2,$3,'due','Pembayaran ganda') RETURNING id",[f.t,b.id,late.amount])).rows[0].id;
 const {digest}=await import('../../src/server/auth.mjs');
 const oldPayload={action:late.action,bookingId:late.bookingId,amount:late.amount,evidenceId:late.evidenceId,method:late.method,issue:late.issue,reference};
 await business('INSERT INTO idempotency(tenant_id,action,key,request_hash,result) VALUES($1,$2,$3,$4,$5)',[f.t,'payment:late_receipt',reference,digest(JSON.stringify(oldPayload)),JSON.stringify({ok:true,ledgerId:extra})]);
 assert.equal((await paymentCommand(owner.actor,late)).ledgerId,extra);
 const after=await status(b.token);
 assert.equal(after.status,'cancelled');assert.equal(after.received,12500);assert.equal(after.refunded,10000);
 assert.equal(after.payments.find(l=>l.id===extra).documentKind,'additional');
 assert.equal((await receipt(b.token,extra)).title,'Bukti penerimaan dana tambahan');
 const historicalRefund=await paymentCommand(owner.actor,{action:'refund',bookingId:b.id,obligationId:legacy,evidenceId:await evidence(),method:'bank'});
 assert.equal((await receipt(b.token,historicalRefund.ledgerId)).documentKind,'refund');
 const settled=await status(b.token);assert.equal(settled.refunded,12500);assert.equal(settled.refunds.filter(o=>o.state==='due').length,0);
});

test('public proof rejects a changed amount before accepting image data',async()=>{
 const f=await fixture();
 const b=await createBooking(f.slug,await request(f));
 await business("UPDATE bookings SET status='held',upfront=5000,hold_until=now()+interval '20 minutes' WHERE tenant_id=$1 AND id=$2",[f.t,b.id]);
 const {uploadProof}=await import('../../src/server/payments.mjs');
 for(const amount of [1,4999,5001]){
  const req=new Request('http://localhost/proof',{method:'POST',headers:{'x-payment-amount':String(amount),'x-request-key':randomBytes(32).toString('hex')},body:'not an image'});
  await assert.rejects(()=>uploadProof(b.token,req),e=>e.status===409&&/Nominal pembayaran berubah/.test(e.message));
 }
});

test('operator detail uses original profile rules even after the tenant configuration changes',async()=>{
 const f=await fixture(),owner=await accountFor(f.t),b=await createBooking(f.slug,await request(f));
 const {operatorDetail}=await import('../../src/server/operator.mjs');
 await q("UPDATE tenants SET config=config||$2::jsonb WHERE id=$1",[f.t,JSON.stringify({leadMin:90,leadMax:1440,holdMinutes:60,maxRetries:5,lateMinutes:30})]);
 const first=await operatorDetail(owner.actor,b.id);
 assert.equal(first.reservationRules.leadMin,0);assert.equal(first.reservationRules.leadMax,43200);assert.equal(first.reservationRules.holdMinutes,30);assert.equal(first.reservationRules.maxRetries,2);assert.equal(first.reservationRules.lateMinutes,15);assert.equal(first.termsAccepted,true);
 await business("UPDATE bookings SET snapshot=snapshot-'leadMin'-'leadMax' WHERE tenant_id=$1 AND id=$2",[f.t,b.id]);
 const historical=await operatorDetail(owner.actor,b.id);assert.equal(historical.reservationRules.leadMin,null);assert.equal(historical.reservationRules.leadMax,null);
});

async function paidBookingFixture(){
 const f=await fixture(),owner=await accountFor(f.t);
 await business("UPDATE services SET payment_mode='prepaid',confirmation='manual' WHERE tenant_id=$1 AND id=$2",[f.t,f.s]);
 const methodId=(await business("INSERT INTO payment_methods(tenant_id,kind,label,details) VALUES($1,'bank','Bank',$2) RETURNING id",[f.t,JSON.stringify({bank:'Bank Uji',accountName:'Fixture',accountNumber:'123'})])).rows[0].id;
 const b=await createBooking(f.slug,{...await request(f),methodId});
 const proofId=(await business("INSERT INTO payment_proofs(tenant_id,booking_id,object_key,amount,status) VALUES($1,$2,$3,10000,'pending') RETURNING id",[f.t,b.id,f.t+'/'+randomUUID()+'.webp'])).rows[0].id;
 await business("UPDATE bookings SET status='proof_pending',hold_until=NULL WHERE tenant_id=$1 AND id=$2",[f.t,b.id]);
 return {f,owner,b,proofId};
}
test('booking-first exact payment acceptance confirms in one idempotent operation',async()=>{
 const {f,owner,b,proofId}=await paidBookingFixture();
 const {paymentCommand}=await import('../../src/server/payments.mjs');
 const cmd={action:'verify_exact',bookingId:b.id,proofId,accept:true};
 const accepted=await Promise.all([paymentCommand(owner.actor,cmd),paymentCommand(owner.actor,cmd)]);
 assert.ok(accepted[0].ledgerId);assert.equal(accepted[0].ledgerId,accepted[1].ledgerId);
 const current=await status(b.token);
 assert.equal(current.status,'confirmed');assert.equal(current.received,10000);
 assert.equal((await business("SELECT count(*)::int n FROM ledger WHERE tenant_id=$1 AND booking_id=$2 AND kind='receipt'",[f.t,b.id])).rows[0].n,1);
});
test('booking-first proof rejection requires a reason and does not record funds',async()=>{
 const {owner,b,proofId}=await paidBookingFixture();
 const {paymentCommand}=await import('../../src/server/payments.mjs');
 const cmd={action:'verify_exact',bookingId:b.id,proofId,accept:false};
 await assert.rejects(()=>paymentCommand(owner.actor,cmd),e=>e.status===400);
 await paymentCommand(owner.actor,{...cmd,reason:'Dana belum diterima'});
 const current=await status(b.token);
 assert.equal(current.status,'correction');assert.equal(current.received,0);
});
test('booking-first expiry releases the slot while pending proof and refund remain actionable',async()=>{
 const {f,owner,b,proofId}=await paidBookingFixture();
 const {paymentCommand}=await import('../../src/server/payments.mjs');
 const {saveRefundDestination}=await import('../../src/server/refund-destination.mjs');
 await business("UPDATE bookings SET starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' WHERE tenant_id=$1 AND id=$2",[f.t,b.id]);
 await business("UPDATE allocations SET starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' WHERE tenant_id=$1 AND booking_id=$2",[f.t,b.id]);
 assert.equal((await status(b.token)).status,'expired');
 assert.equal((await business('SELECT status FROM payment_proofs WHERE tenant_id=$1 AND id=$2',[f.t,proofId])).rows[0].status,'pending');
 assert.equal((await business('SELECT count(*)::int n FROM allocations WHERE tenant_id=$1 AND booking_id=$2 AND active',[f.t,b.id])).rows[0].n,0);
 const cmd={action:'verify_exact',bookingId:b.id,proofId,accept:true};
 const accepted=await paymentCommand(owner.actor,cmd);
 assert.equal((await paymentCommand(owner.actor,cmd)).ledgerId,accepted.ledgerId);
 const closed=await status(b.token),ob=closed.refunds.find(o=>o.state==='due');
 assert.equal(closed.status,'expired');assert.equal(Number(ob.amount),10000);
 await assert.rejects(()=>saveRefundDestination(b.token,{bank:'Bank Uji',accountNumber:'1234567890',accountName:'Fixture'}),e=>e.status===410);
 const refund={action:'refund_simple',bookingId:b.id,obligationId:ob.id};
 const results=await Promise.all([paymentCommand(owner.actor,refund),paymentCommand(owner.actor,refund)]);
 assert.ok(results[0].ledgerId);assert.equal(results[0].ledgerId,results[1].ledgerId);
 const ledger=(await business('SELECT method,evidence_id FROM ledger WHERE tenant_id=$1 AND id=$2',[f.t,results[0].ledgerId])).rows[0];
 assert.equal(ledger.method,'manual');assert.equal(ledger.evidence_id,null);
 const settled=await status(b.token);
 assert.equal(settled.status,'expired');assert.equal(settled.refunded,10000);
});

test('legacy visitor questions no longer block booking; consent is required on both channels',async()=>{const f=await fixture(),owner=await accountFor(f.t);await business("UPDATE services SET config=jsonb_set(config,'{fields}',$3::jsonb) WHERE tenant_id=$1 AND id=$2",[f.t,f.s,JSON.stringify([{key:'team',label:'Nama tim',type:'text',required:true,options:[]}])]);const {publicCatalog}=await import('../../src/server/public.mjs');const catalog=await publicCatalog(f.slug);assert.deepEqual(catalog.services.find(s=>s.id===f.s).fields,[]);const x=await request(f);await assert.rejects(()=>createBooking(null,{...x,consent:false},owner.actor),e=>e.status===400);const b=await createBooking(f.slug,x);const row=(await business('SELECT answers,snapshot FROM bookings WHERE tenant_id=$1 AND id=$2',[f.t,b.id])).rows[0];assert.deepEqual(row.answers,{});assert.deepEqual(row.snapshot.policy.fields,[]);assert.equal(row.snapshot.termsAccepted,true);const y=await request(f,{...f.range,start:new Date(Date.parse(f.range.start)+7200000).toISOString(),end:new Date(Date.parse(f.range.end)+7200000).toISOString()});const manual=await createBooking(null,{...y,answers:{team:'ignored'}},owner.actor);assert.deepEqual((await business('SELECT answers FROM bookings WHERE tenant_id=$1 AND id=$2',[f.t,manual.id])).rows[0].answers,{});});


test('relogin replaces only the session from the matching browser role',async()=>{
 const {login,session,hashPassword}=await import('../../src/server/auth.mjs');
 const username='relogin-'+randomUUID(),password='session rotation fixture';
 await q("INSERT INTO accounts(username,password_hash,role) VALUES($1,$2,'admin')",[username,await hashPassword(password)]);
 const first=await login(username,password),other=await login(username,password);
 const unchanged=await login(username,password,'auto',{customer:first.raw});
 await session(first.raw,['admin']);
 const replaced=await login(username,password,'auto',{admin:first.raw});
 await assert.rejects(()=>session(first.raw,['admin']),e=>e.status===401);
 for(const token of [other.raw,unchanged.raw,replaced.raw])await session(token,['admin']);
});

test('runtime roles cannot switch identity, mutate history or assume legacy privileges',async()=>{
 for(const role of ['tenant','control','public']){
  const pool=db(role);
  const {rows:[identity]}=await pool.query('SELECT current_user AS name');
  assert.equal(identity.name,'booking_'+role);
  for(const target of ['tenant','control','public','migrator','runtime']){
   if(target!==role)await assert.rejects(pool.query('SET ROLE booking_'+target),e=>e.code==='42501');
  }
  for(const relation of ['ledger','audit_events']){
   for(const command of ['DELETE FROM ','TRUNCATE ']){
    const client=await pool.connect();
    try{
     await client.query('BEGIN');
     await assert.rejects(client.query(command+'public.'+relation),e=>e.code==='42501');
    }finally{await client.query('ROLLBACK');client.release();}
   }
  }
  for(const relation of role==='tenant'?['notification_outbox','customer_password_tokens']:['bookings','ledger','payment_proofs','allocations','services']){
   await assert.rejects(pool.query('SELECT * FROM public.'+relation),e=>e.code==='42501');
  }
 }
 const old=new URL(url);old.username='booking_runtime';
 const client=new pg.Client({connectionString:old.href});
 try{await assert.rejects(client.connect(),e=>['28000','28P01','42501'].includes(e.code));}finally{await client.end();}
 assert.deepEqual((await db().query("SELECT rolcanlogin,has_database_privilege(oid,current_database(),'CONNECT') AS allowed FROM pg_roles WHERE rolname='booking_runtime'")).rows,[{rolcanlogin:false,allowed:false}]);
});

test('public slug and tenant alone cannot read PII or settle a booking, token only unlocks its reservation',async()=>{
 const f=await fixture(),first=await createBooking(f.slug,await request(f));
 const second=await createBooking(f.slug,await request(f,{...f.range,start:new Date(Date.parse(f.range.start)+7200000).toISOString(),end:new Date(Date.parse(f.range.end)+7200000).toISOString()}));
 const {publicTx,tenantScope}=await import('../../src/server/db.mjs');
 const {privateBooking}=await import('../../src/server/public.mjs');
 await publicTx(async c=>{
  await tenantScope(c,f.t);
  assert.equal((await c.query('SELECT * FROM bookings')).rowCount,0);
  assert.equal((await c.query('SELECT * FROM ledger')).rowCount,0);
  await privateBooking(c,first.token);
  assert.deepEqual((await c.query('SELECT id FROM bookings')).rows,[{id:first.id}]);
  assert.equal((await c.query('SELECT * FROM bookings WHERE id=$1',[second.id])).rowCount,0);
  await assert.rejects(c.query("UPDATE bookings SET status='completed'"),e=>e.code==='42501');
  throw Error('abort public transaction');
 },{slug:f.slug}).catch(e=>assert.equal(e.message,'abort public transaction'));
 await assert.rejects(publicTx(async c=>{
  await tenantScope(c,f.t);
  await privateBooking(c,first.token);
  const key=randomBytes(32).toString('hex');
  await c.query("SELECT set_config('booking.request_key',$1,true)",[key]);
  await c.query("INSERT INTO new_requests(tenant_id,action,key,request_hash,result) VALUES($1,'public_book',$2,$3,$4)",
   [f.t,key,'a'.repeat(64),{id:second.id}]);
 },{slug:f.slug}),e=>e.code==='44000');
 assert.equal((await db('public').query('SELECT * FROM booking_api.bookings')).rowCount,0);
 assert.equal((await status(first.token)).status,'confirmed');
});

test('aborted tenant mutation rolls back and clears the same pooled connection',async()=>{
 const f=await fixture();
 const {tx,tenantScope}=await import('../../src/server/db.mjs');
 await assert.rejects(tx(async c=>{
  await tenantScope(c,f.t);
  await c.query("UPDATE services SET name='aborted'");
  throw Error('rollback fixture');
 }),/rollback fixture/);
 assert.equal((await db('tenant').query('SELECT * FROM services')).rowCount,0);
 assert.equal((await business('SELECT name FROM services WHERE tenant_id=$1',[f.t])).rows[0].name,'Fixture');
});
