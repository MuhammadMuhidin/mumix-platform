import {tx,principal,HttpError} from './db.mjs';
import {z,id,name,parse,one,randomUUID} from './input.mjs';
import {hashPassword} from './auth.mjs';
import {opaqueToken} from '../shared/platform-security.mjs';
import {passwordRecovery,customerEmail} from './recovery.mjs';
const role='EMPLOYEE';
const email=z.string().refine(v=>{try{customerEmail(v);return true;}catch{return false;}}).transform(customerEmail);
const denied=()=>new HttpError(403,'Akses ditolak.');
async function ownerTask(raw,work){
 return tx('control',async c=>{
  const a=await principal(c,raw);
  if(!a||a.role!=='OWNER'||a.must_change_password||!a.entitled)throw denied();
  const o=await one(c,'SELECT enabled,subscription_end FROM outlets WHERE id=$1 FOR UPDATE',[a.tenant_id]);
  const b=await principal(c,raw);
  if(!o.enabled||!b||b.account_id!==a.account_id||b.role!=='OWNER'||!b.entitled||b.must_change_password)throw denied();
  return work(c,b);
 });
}
async function event(c,a,action,id){await c.query('INSERT INTO platform_audit(actor_id,action,resource_id) VALUES($1,$2,$3)',[a.account_id,action,id]);}
export async function inviteOperator(raw,input){
 const x=parse(z.strictObject({name,username:email}),input);
 return ownerTask(raw,async(c,a)=>{
  const uid=randomUUID(),hash=await hashPassword(opaqueToken('hex'));
  await c.query('INSERT INTO accounts(id,tenant_id,username,password_hash,role,must_change_password,password_setup_pending,display_name) VALUES($1,$2,$3,$4,$5,false,true,$6)',[uid,a.tenant_id,x.username,hash,role,x.name]);
  if(!await passwordRecovery.issue(c,{id:uid,email:x.username,setupPending:true},'setup'))throw new HttpError(409,'Undangan belum dapat dijadwalkan.');
  await event(c,a,'OPERATOR_INVITED',uid);return {id:uid};
 });
}
export async function manageOperator(raw,input){
 const x=parse(z.strictObject({accountId:id,active:z.boolean()}),input);
 return ownerTask(raw,async(c,a)=>{
  const u=await one(c,'SELECT id FROM accounts WHERE id=$1 AND tenant_id=$2 AND role=$3 FOR UPDATE',[x.accountId,a.tenant_id,role]);
  await c.query('UPDATE accounts SET active=$2 WHERE id=$1',[u.id,x.active]);
  if(!x.active){await c.query('DELETE FROM sessions WHERE account_id=$1',[u.id]);await passwordRecovery.revoke(c,u.id);await passwordRecovery.cancelEmailChange(c,u.id);}
  await event(c,a,'OPERATOR_STATUS_CHANGED',u.id);return {id:u.id};
 });
}
export async function resendOperatorSetup(raw,input){
 const x=parse(z.strictObject({accountId:id}),input);
 return ownerTask(raw,async(c,a)=>{
  const u=await one(c,'SELECT id,username AS email,password_setup_pending AS "setupPending" FROM accounts WHERE id=$1 AND tenant_id=$2 AND role=$3 AND active FOR UPDATE',[x.accountId,a.tenant_id,role]);
  if(!u.setupPending)throw new HttpError(409,'Akun sudah diatur.');
  const queued=await passwordRecovery.issue(c,u,'setup');
  if(queued)await event(c,a,'OPERATOR_SETUP_QUEUED',u.id);
  return {queued};
 });
}
