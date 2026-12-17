import {createRecovery,normalizeEmail} from '../shared/password-email/recovery.mjs';
import {createNotificationWorker} from '../shared/password-email/notification-worker.mjs';
import nodemailer from 'nodemailer';
import {hashPassword,passwordMatches} from './auth.mjs';
import {tx} from './db.mjs';
const product='laundry';
const transaction=work=>tx('control',work);
const query=async(c,sql,values)=>(await c.query(sql,values)).rows;
export function customerEmail(value){
 const email=normalizeEmail(value);
 if(email.length>120)throw new Error('INVALID_EMAIL');
 return email;
}
async function recoveryAccount(c,{accountId=undefined,email=undefined,tenantId=undefined},ownerOnly=false){
 if(!accountId&&!email&&!tenantId||email&&email.length>120)return null;
 const where=accountId?'id=$1':tenantId?'tenant_id=$1':'username=$1';
 const scope=ownerOnly||tenantId?"role='OWNER'":"role<>'ADMIN'";
 const candidate=(await c.query('SELECT id,tenant_id FROM accounts WHERE '+scope+' AND '+where,[accountId??tenantId??email])).rows[0];
 if(!candidate)return null;
 const o=(await c.query('SELECT enabled FROM outlets WHERE id=$1 FOR UPDATE',[candidate.tenant_id])).rows[0];
 if(!o?.enabled)return null;
 const a=(await c.query('SELECT id,username AS email,password_hash AS "passwordHash",password_setup_pending AS "setupPending" FROM accounts WHERE id=$1 AND tenant_id=$2 AND '+scope+' AND active FOR UPDATE',[candidate.id,candidate.tenant_id])).rows[0];
 if(!a||email&&a.email!==email)return null;
 try{customerEmail(a.email);}catch{return null;}
 return a;
}
export const recoveryOwner=(c,filter)=>recoveryAccount(c,filter,true);
async function event(c,id,action){await c.query('INSERT INTO platform_audit(actor_id,action,resource_id) VALUES($1,$2,$1)',[id,action]);}
export const passwordRecovery=createRecovery({
 product,origin:()=>process.env.APP_ORIGIN,passwordPath:'/login/pengaturan-kata-sandi',transaction,query,findAccount:recoveryAccount,
 async passwordAllowed(a,p){return p!==a.email&&!await passwordMatches(a.passwordHash,p);},
 emailChange:{
  path:'/login/konfirmasi-email',findAccount:(c,accountId)=>recoveryOwner(c,{accountId}),
  async inUse(c,email){return email.length>120||Boolean((await c.query('SELECT 1 FROM accounts WHERE username=$1',[email])).rowCount);},
  async update(c,a,email){await c.query('UPDATE accounts SET username=$2,email_verified_at=clock_timestamp() WHERE id=$1',[a.id,email]);await c.query('DELETE FROM sessions WHERE account_id=$1',[a.id]);await event(c,a.id,'OWNER_EMAIL_CONFIRMED');}
 },
 hashPassword,
 async updatePassword(c,a,hash,purpose){
  await c.query("UPDATE accounts SET password_hash=$2,must_change_password=false,password_setup_pending=false,email_verified_at=CASE WHEN $3='setup' THEN clock_timestamp() ELSE email_verified_at END,password_updated_at=CASE WHEN $3='reset' THEN clock_timestamp() ELSE password_updated_at END WHERE id=$1",[a.id,hash,purpose]);
  await c.query('DELETE FROM sessions WHERE account_id=$1',[a.id]);await event(c,a.id,'ACCOUNT_PASSWORD_RECOVERED');
 },createTransport:nodemailer.createTransport
});
export const notificationWorker=createNotificationWorker({product,transaction,query,createTransport:nodemailer.createTransport});
