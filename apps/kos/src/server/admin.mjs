import {adminTask,HttpError} from './db.mjs';
import {z,id,parse,one,randomUUID} from './input.mjs';
import {hashPassword} from './auth.mjs';
import {opaqueToken} from '../shared/platform-security.mjs';
import {passwordRecovery,recoveryOwner,customerEmail} from './recovery.mjs';
import {canResendReset} from '../shared/password-email/recovery.mjs';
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
  const o=await one(c,'SELECT id,subscription_end,enabled FROM outlets WHERE id=$1 FOR UPDATE',[x.tenantId]);
  const prior=(await c.query('SELECT id,tenant_id,plan_id FROM subscriptions WHERE request_key=$1',[x.requestKey])).rows[0];
  if(prior){if(prior.tenant_id!==o.id||prior.plan_id!==x.planId)throw conflict();return {id:prior.id};}
  if(!o.enabled||(o.subscription_end.getTime()===0)!==x.activate||o.subscription_end.toISOString()!==x.expectedEnd)throw conflict();
  const p=await one(c,'SELECT id,name,duration_days,price FROM plans WHERE id=$1 AND active FOR SHARE',[x.planId]);
  const s=await one(c,"SELECT greatest(clock_timestamp(),$1::timestamptz) AS start",[o.subscription_end]);
  const e=await one(c,"SELECT $1::timestamptz+($2::integer*interval '24 hours') AS finish",[s.start,p.duration_days]);
  const sid=randomUUID();
  await c.query('UPDATE outlets SET subscription_end=$2 WHERE id=$1',[o.id,e.finish]);
  await c.query('INSERT INTO subscriptions(id,tenant_id,plan_id,plan_name,duration_days,price,starts_at,ends_at,admin_id,request_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[sid,o.id,p.id,p.name,p.duration_days,p.price,s.start,e.finish,a.account_id,x.requestKey]);
  await event(c,a,x.activate?'SUBSCRIPTION_ACTIVATED':'SUBSCRIPTION_RENEWED',o.id);return {id:sid};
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
export async function overview(raw,input){
 const x=parse(z.strictObject({q:z.string().trim().max(100).default(''),page:z.number().int().min(1).max(100000).default(1)}),input??{});
 return adminTask(raw,async c=>{
  const q='%'+x.q.replace(/[\\%_]/g,s=>'\\'+s)+'%';
  const data=await c.query("SELECT o.id,o.name,o.slug,o.enabled,o.subscription_end,a.id AS owner_id,a.username,a.email_verified_at,a.password_updated_at,a.password_setup_pending FROM outlets o JOIN accounts a ON a.tenant_id=o.id AND a.role='OWNER' WHERE o.name ILIKE $1 OR o.slug ILIKE $1 OR a.username ILIKE $1 ORDER BY o.created_at DESC,o.id LIMIT 26 OFFSET $2",[q,(x.page-1)*25]);
  const outlets=data.rows.slice(0,25),ids=outlets.map(o=>o.owner_id),passwords=await passwordRecovery.statuses(c,ids),emails=await passwordRecovery.emailStatuses(c,ids);
  return {outlets:outlets.map(o=>({...o,passwordDelivery:passwords.get(o.owner_id)??null,emailChange:emails.get(o.owner_id)??null})),hasNext:data.rows.length>25,plans:(await c.query('SELECT id,name,description,duration_days,price,regular_price,active,featured FROM plans ORDER BY price,id LIMIT 100')).rows};
 });
}
