import {adminTask,HttpError} from './db.mjs';
import {z,id,parse,one,randomUUID} from './input.mjs';
import {hashPassword} from './auth.mjs';
import {opaqueToken} from '../shared/platform-security.mjs';
import {passwordRecovery,recoveryOwner,customerEmail} from './recovery.mjs';
import {canResendReset} from '../shared/password-email/recovery.mjs';
import {smtpOptions} from '../shared/password-email/index.mjs';
const email=z.string().refine(v=>{try{customerEmail(v);return true;}catch{return false;}}).transform(customerEmail);
const amount=z.number().int().min(0).max(1e12);
const plan=z.strictObject({id:id.optional(),name:z.string().trim().min(1).max(100),description:z.string().trim().max(2000),durationDays:z.number().int().min(1).max(3660),price:amount,regularPrice:amount.nullable(),featured:z.boolean(),active:z.boolean()}).refine(v=>v.regularPrice===null||v.regularPrice>v.price);
const conflict=()=>new HttpError(409,'Perubahan bertentangan dengan keadaan saat ini.');
async function event(c,a,action,object){await c.query('INSERT INTO platform_audit(actor_id,action,resource_id) VALUES($1,$2,$3)',[a.account_id,action,object]);}
export async function savePlan(raw,input){
 const x=parse(plan,input);
 return adminTask(raw,async(c,a)=>{
  await c.query('SELECT pg_advisory_xact_lock(713296403::bigint)');
  const pid=x.id??randomUUID();
  if(x.active&&x.featured)await c.query('UPDATE plans SET featured=false WHERE active AND featured AND id<>$1',[pid]);
  const values=[pid,x.name,x.description,x.durationDays,x.price,x.regularPrice,x.active&&x.featured,x.active];
  if(x.id)await one(c,'UPDATE plans SET name=$2,description=$3,duration_days=$4,price=$5,regular_price=$6,featured=$7,active=$8 WHERE id=$1 RETURNING id',values);
  else await c.query('INSERT INTO plans(id,name,description,duration_days,price,regular_price,featured,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',values);
  await event(c,a,x.id?'PLAN_UPDATED':'PLAN_CREATED',pid);return {id:pid};
 });
}
export async function createCustomer(raw,input){
 const x=parse(z.strictObject({name:z.string().trim().min(1).max(160),slug:z.string().min(3).max(63).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),username:email}),input);
 return adminTask(raw,async(c,a)=>{
  const hash=await hashPassword(opaqueToken('hex')),tid=randomUUID(),uid=randomUUID();
  await c.query("INSERT INTO outlets(id,name,slug,subscription_end) VALUES($1,$2,$3,'epoch')",[tid,x.name,x.slug]);
  await c.query("INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password,password_setup_pending) VALUES($1,$2,$3,$4,'OWNER',false,true)",[uid,tid,x.username,hash]);
  if(!await passwordRecovery.issue(c,{id:uid,email:x.username,setupPending:true},'setup'))throw conflict();
  await event(c,a,'CUSTOMER_CREATED',tid);return {id:tid};
 });
}
export async function grantSubscription(raw,input){
 const x=parse(z.strictObject({tenantId:id,planId:id,requestKey:id,expectedEnd:z.iso.datetime(),activate:z.boolean()}),input);
 return adminTask(raw,async(c,a)=>{
  const o=await one(c,'SELECT id,subscription_end,subscription_end::text AS subscription_end_exact,enabled FROM outlets WHERE id=$1 FOR UPDATE',[x.tenantId]);
  const prior=(await c.query('SELECT id,tenant_id,plan_id FROM subscriptions WHERE request_key=$1',[x.requestKey])).rows[0];
  if(prior){if(prior.tenant_id!==o.id||prior.plan_id!==x.planId)throw conflict();return {id:prior.id};}
  if(!o.enabled||(o.subscription_end.getTime()===0)!==x.activate||o.subscription_end.toISOString()!==x.expectedEnd)throw conflict();
  const p=await one(c,'SELECT id,name,duration_days,price FROM plans WHERE id=$1 AND active FOR SHARE',[x.planId]);
  const s=await one(c,"SELECT greatest(clock_timestamp(),$1::timestamptz)::text AS start",[o.subscription_end_exact]);
  const e=await one(c,"SELECT ($1::timestamptz+($2::integer*interval '24 hours'))::text AS finish",[s.start,p.duration_days]);
  const sid=randomUUID();
  await c.query('UPDATE outlets SET subscription_end=$2 WHERE id=$1',[o.id,e.finish]);
  await c.query('INSERT INTO subscriptions(id,tenant_id,plan_id,plan_name,duration_days,price,starts_at,ends_at,admin_id,request_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[sid,o.id,p.id,p.name,p.duration_days,p.price,s.start,e.finish,a.account_id,x.requestKey]);
  await event(c,a,x.activate?'SUBSCRIPTION_ACTIVATED':'SUBSCRIPTION_RENEWED',o.id);return {id:sid};
 });
}
export async function changeSignupSetting(raw,input){
 const x=parse(z.strictObject({enabled:z.boolean()}),input);
 return adminTask(raw,async(c,a)=>{
  if(x.enabled){
   try{
    smtpOptions(process.env);
    if(!/^[a-fA-F0-9]{64}$/.test(process.env.SMTP_OUTBOX_KEY??''))throw new Error('INVALID_OUTBOX_KEY');
   }catch{
    throw new HttpError(503,'Konfigurasi email belum siap. Hubungi operator.');
   }
  }
  const row=await one(c,'UPDATE signup_settings SET enabled=$1 WHERE singleton=true RETURNING enabled',[x.enabled]);
  await event(c,a,x.enabled?'SIGNUP_ENABLED':'SIGNUP_DISABLED',a.account_id);
  return {enabled:row.enabled};
 });
}
export async function manageCustomer(raw,input){
 const x=parse(z.strictObject({tenantId:id,enabled:z.boolean()}),input);
 return adminTask(raw,async(c,a)=>{
  const o=await one(c,'SELECT id FROM outlets WHERE id=$1 FOR UPDATE',[x.tenantId]);
  await c.query('UPDATE outlets SET enabled=$2 WHERE id=$1',[o.id,x.enabled]);
  if(!x.enabled){
   await c.query('SELECT id FROM accounts WHERE tenant_id=$1 ORDER BY id FOR UPDATE',[o.id]);
   await c.query('DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE tenant_id=$1)',[o.id]);
   const users=(await c.query("SELECT id FROM accounts WHERE tenant_id=$1 AND role<>'ADMIN'",[o.id])).rows;
   for(const u of users){await passwordRecovery.revoke(c,u.id);await passwordRecovery.cancelEmailChange(c,u.id);}
  }
  await event(c,a,'OUTLET_STATUS_CHANGED',o.id);return {id:o.id};
 });
}
export async function sendCustomerRecovery(raw,input){
 const x=parse(z.strictObject({tenantId:id,username:email,action:z.enum(['reset','resend_setup','resend_reset'])}),input);
 return adminTask(raw,async(c,a)=>{
  const owner=await recoveryOwner(c,{tenantId:x.tenantId});
  if(!owner||owner.email!==x.username)throw conflict();
  const purpose=x.action==='resend_setup'?'setup':'reset';
  if(owner.setupPending!==(purpose==='setup')||x.action==='resend_reset'&&!canResendReset(await passwordRecovery.status(c,owner.id)))throw conflict();
  const queued=await passwordRecovery.issue(c,owner,purpose);
  if(queued)await event(c,a,purpose==='setup'?'OWNER_SETUP_QUEUED':'OWNER_RESET_QUEUED',owner.id);
  return {queued};
 });
}
export async function changeCustomerEmail(raw,input){
 const x=parse(z.discriminatedUnion('action',[z.strictObject({tenantId:id,username:email,email,action:z.literal('request')}),z.strictObject({tenantId:id,username:email,action:z.enum(['resend','cancel'])})]),input);
 return adminTask(raw,async(c,a)=>{
  const owner=await recoveryOwner(c,{tenantId:x.tenantId});
  if(!owner||owner.email!==x.username||!await passwordRecovery.requestEmailChange(c,owner,x.action,x.email))throw conflict();
  await event(c,a,'OWNER_EMAIL_'+x.action.toUpperCase(),owner.id);return {ok:true};
 });
}
const wibMonth=()=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit'}).formatToParts(new Date());return `${parts.find(p=>p.type==='year').value}-${parts.find(p=>p.type==='month').value}`;};
const monthSchema=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional();
const csvCell=v=>{const s=String(v??'');const safe=/^[=+\-@\t\r]/.test(s)?"'"+s:s;return '"'+safe.replace(/"/g,'""')+'"';};
export async function exportHistory(raw,input){
 const x=parse(z.strictObject({q:z.string().trim().max(100).default(''),month:monthSchema}),input??{});
 const month=x.month||wibMonth();
 return adminTask(raw,async c=>{
  const q='%'+x.q.replace(/[\\%_]/g,s=>'\\'+s)+'%';
  const rows=(await c.query("SELECT o.name,o.slug,s.plan_name,s.price,s.created_at,s.starts_at,s.ends_at FROM subscriptions s JOIN outlets o ON o.id=s.tenant_id WHERE to_char(s.created_at AT TIME ZONE 'Asia/Jakarta','YYYY-MM')=$1 AND (o.name ILIKE $2 OR o.slug ILIKE $2 OR s.plan_name ILIKE $2) ORDER BY s.created_at DESC,s.id DESC LIMIT 10001",[month,q])).rows;
  if(rows.length>10000)throw new HttpError(400,'Ekspor dibatasi 10.000 baris. Persempit pencarian.');
  const fmt=d=>new Date(d).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'});
  const lines=[['Outlet','Slug','Paket','Dicatat (WIB)','Mulai (WIB)','Berakhir (WIB)','Nominal'].map(csvCell).join(',')];
  for(const r of rows)lines.push([r.name,r.slug,r.plan_name,fmt(r.created_at),fmt(r.starts_at),fmt(r.ends_at),r.price].map(csvCell).join(','));
  return {month,csv:lines.join('\r\n')+'\r\n'};
 });
}
export async function overview(raw,input){
 const x=parse(z.strictObject({
  q:z.string().trim().max(100).default(''),
  page:z.number().int().min(1).max(100000).default(1),
  account:z.enum(['','aktif','nonaktif']).default(''),
  status:z.enum(['','aktif','segera','menunggu','kedaluwarsa','nonaktif','uji-coba']).default(''),
  month:monthSchema,
 }),input??{});
 const month=x.month||wibMonth();
 return adminTask(raw,async c=>{
  const q='%'+x.q.replace(/[\\%_]/g,s=>'\\'+s)+'%';
  const account=x.account||(x.status==='nonaktif'?'nonaktif':'');
  const status=x.status==='nonaktif'?'':x.status;
  const where=["(o.name ILIKE $1 OR o.slug ILIKE $1 OR a.username ILIKE $1)"];
  const params=[q,(x.page-1)*25];
  if(account==='aktif')where.push('o.enabled=true');
  else if(account==='nonaktif')where.push('o.enabled=false');
  if(status==='menunggu')where.push("o.subscription_end='epoch'::timestamptz");
  else if(status==='kedaluwarsa')where.push("o.subscription_end<>'epoch'::timestamptz AND o.subscription_end<=clock_timestamp()");
  else if(status==='segera')where.push("o.subscription_end>clock_timestamp() AND o.subscription_end<=clock_timestamp()+interval '7 days'");
  else if(status==='aktif')where.push("o.subscription_end>clock_timestamp()");
  else if(status==='uji-coba')where.push("o.enabled AND o.subscription_end>clock_timestamp() AND EXISTS(SELECT 1 FROM signup_trials t WHERE t.tenant_id=o.id AND t.started_at<=clock_timestamp() AND t.ends_at>clock_timestamp() AND o.subscription_end>=t.ends_at)");
  const data=await c.query(`SELECT o.id,o.name,o.slug,o.enabled,o.subscription_end,a.id AS owner_id,a.username,a.email_verified_at,a.password_updated_at,a.password_setup_pending,EXISTS(SELECT 1 FROM signup_trials t WHERE t.tenant_id=o.id AND (t.ends_at=o.subscription_end OR (t.started_at<=clock_timestamp() AND t.ends_at>clock_timestamp() AND o.subscription_end>t.ends_at))) AS is_trial,(SELECT s.plan_name FROM subscriptions s WHERE s.tenant_id=o.id ORDER BY s.created_at DESC,s.id DESC LIMIT 1) AS last_plan FROM outlets o JOIN accounts a ON a.tenant_id=o.id AND a.role='OWNER' WHERE ${where.join(' AND ')} ORDER BY o.created_at DESC,o.id LIMIT 26 OFFSET $2`,params);
  const outlets=data.rows.slice(0,25),ids=outlets.map(o=>o.owner_id),passwords=await passwordRecovery.statuses(c,ids),emails=await passwordRecovery.emailStatuses(c,ids);
  const currentMonth=wibMonth();
  const [summaryRow,revRow,historyRows,historyAgg,monitoringRows,signupRow,trialRow]=await Promise.all([
   c.query("SELECT count(*)::int AS total, count(*) FILTER (WHERE enabled=false)::int AS disabled, count(*) FILTER (WHERE subscription_end='epoch'::timestamptz)::int AS pending, count(*) FILTER (WHERE subscription_end<>'epoch'::timestamptz AND subscription_end<=clock_timestamp())::int AS expired, count(*) FILTER (WHERE subscription_end>clock_timestamp() AND subscription_end<=clock_timestamp()+interval '7 days')::int AS expiring, count(*) FILTER (WHERE subscription_end>clock_timestamp())::int AS active, (SELECT count(*)::int FROM plans WHERE active) AS plans FROM outlets"),
   c.query("SELECT coalesce(sum(price),0)::text AS revenue FROM subscriptions WHERE to_char(created_at AT TIME ZONE 'Asia/Jakarta','YYYY-MM')=$1",[currentMonth]),
   c.query("SELECT s.id,s.plan_name,s.price,s.created_at,s.starts_at,s.ends_at,o.name AS outlet_name,o.slug AS outlet_slug FROM subscriptions s JOIN outlets o ON o.id=s.tenant_id WHERE to_char(s.created_at AT TIME ZONE 'Asia/Jakarta','YYYY-MM')=$1 AND (o.name ILIKE $2 OR o.slug ILIKE $2 OR s.plan_name ILIKE $2) ORDER BY s.created_at DESC,s.id DESC LIMIT 26 OFFSET $3",[month,q,(x.page-1)*25]),
   c.query("SELECT count(*)::int AS count,coalesce(sum(s.price),0)::text AS total FROM subscriptions s JOIN outlets o ON o.id=s.tenant_id WHERE to_char(s.created_at AT TIME ZONE 'Asia/Jakarta','YYYY-MM')=$1 AND (o.name ILIKE $2 OR o.slug ILIKE $2 OR s.plan_name ILIKE $2)",[month,q]),
   c.query("SELECT p.id,p.action,p.resource_id,p.created_at,a.username AS actor_username FROM platform_audit p JOIN accounts a ON a.id=p.actor_id WHERE p.action ILIKE $1 OR p.resource_id::text ILIKE $1 OR a.username ILIKE $1 ORDER BY p.created_at DESC,p.id DESC LIMIT 26 OFFSET $2",[q,(x.page-1)*25]),
   c.query("SELECT enabled FROM signup_settings WHERE singleton=true"),
   c.query("SELECT count(*)::int AS count, count(*) FILTER (WHERE o.enabled AND t.started_at<=clock_timestamp() AND t.ends_at>clock_timestamp() AND o.subscription_end>=t.ends_at)::int AS active FROM signup_trials t JOIN outlets o ON o.id=t.tenant_id"),
  ]);
  return {
   now:Date.now(),
   outlets:outlets.map(o=>({...o,passwordDelivery:passwords.get(o.owner_id)??null,emailChange:emails.get(o.owner_id)??null})),
   hasNext:data.rows.length>25,
   plans:(await c.query('SELECT id,name,description,duration_days,price,regular_price,active,featured FROM plans ORDER BY price,id LIMIT 100')).rows,
   summary:{...summaryRow.rows[0],revenue:revRow.rows[0].revenue,month:currentMonth},
   history:{rows:historyRows.rows.slice(0,25),hasNext:historyRows.rows.length>25,count:historyAgg.rows[0].count,total:historyAgg.rows[0].total,month},
   monitoring:{rows:monitoringRows.rows.slice(0,25),hasNext:monitoringRows.rows.length>25},
   signup:{enabled:Boolean(signupRow.rows[0]?.enabled),trialCount:trialRow.rows[0]?.count??0,activeTrials:trialRow.rows[0]?.active??0},
  };
 });
}
