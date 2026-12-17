import {createNotificationWorker} from '../shared/password-email/notification-worker.mjs';
import nodemailer from 'nodemailer';
import argon2 from 'argon2';
import {createRecovery,normalizeEmail} from '../shared/password-email/recovery.mjs';
import {hashPassword} from './auth.mjs';
import {tx,controlTx,audit,tenantScope} from './db.mjs';

const maximumEmailLength=150;
export function customerEmail(value){
 const email=normalizeEmail(value);
 if(email.length>maximumEmailLength)throw Error('INVALID_EMAIL');
 return email;
}

export function isCustomerEmail(value){
 try{customerEmail(value);return true;}catch{return false;}
}

/** @param {import('pg').PoolClient} client
 * @param {import('../shared/password-email/recovery.mjs').AccountFilter} filter
 */
async function recoveryOwner(client,{accountId,email},allowLegacy=false){
 if(email&&email.length>maximumEmailLength)return null;
 const candidate=(await client.query(accountId?
  "SELECT id,tenant_id FROM accounts WHERE role='owner' AND id=$1":
  "SELECT id,tenant_id FROM accounts WHERE role='owner' AND username=$1",[accountId??email])).rows[0];
 if(!candidate)return null;
 const tenant=(await client.query('SELECT suspension FROM tenants WHERE id=$1 FOR UPDATE',[candidate.tenant_id])).rows[0];
 if(!tenant||tenant.suspension==='blocked')return null;
 const account=(await client.query(`
  SELECT id,tenant_id,username AS email,password_hash AS "passwordHash",password_setup_pending AS "setupPending" FROM accounts
  WHERE id=$1 AND tenant_id=$2 AND role='owner' AND active FOR UPDATE`,[candidate.id,candidate.tenant_id])).rows[0];
 if(!account||(email&&account.email!==email)||(!allowLegacy&&!isCustomerEmail(account.email)))return null;
 return account;
}

export const passwordRecovery=createRecovery({
 product:'booking',
 origin:()=>process.env.APP_ORIGIN,
 passwordPath:'/login/pengaturan-kata-sandi',
 transaction:controlTx,
 async query(client,sql,values){return (await client.query(sql,values)).rows;},
 findAccount:recoveryOwner,
 async passwordAllowed(account,password){return !account.passwordHash||!await argon2.verify(account.passwordHash,password);},
 emailChange:{
  path:'/login/konfirmasi-email',
  findAccount:(client,accountId)=>recoveryOwner(client,{accountId},true),
  async inUse(client,email){return (await client.query('SELECT 1 FROM accounts WHERE username=$1',[email])).rows.length>0;},
  async update(client,account,email){
   const {rows:[owner]}=await client.query('UPDATE accounts SET username=$2,email_verified_at=clock_timestamp() WHERE id=$1 RETURNING tenant_id',[account.id,email]);
   await client.query('DELETE FROM sessions WHERE account_id=$1',[account.id]);
   await audit(client,owner.tenant_id,account.id,'owner_email_confirmed',account.id);
  },
 },
 hashPassword,
 async updatePassword(client,account,passwordHash,purpose){
  const {rows:[owner]}=await client.query(`UPDATE accounts SET password_hash=$2,must_change_password=false,
   temporary_password_expires_at=NULL,password_setup_pending=false,email_verified_at=CASE WHEN $3='setup' THEN clock_timestamp() ELSE email_verified_at END,password_updated_at=CASE WHEN $3='reset' THEN clock_timestamp() ELSE password_updated_at END WHERE id=$1 RETURNING tenant_id`,[account.id,passwordHash,purpose]);
  await client.query('DELETE FROM sessions WHERE account_id=$1',[account.id]);
  await audit(client,owner.tenant_id,account.id,'owner_password_recovered',account.id);
 },
 createTransport:nodemailer.createTransport,
});

export const notificationWorker=createNotificationWorker({product:'booking',transaction:controlTx,async query(client,sql,values){return (await client.query(sql,values)).rows;},
 async validateJob(job){
  const checks={
   'booking.created':"SELECT 1 FROM bookings WHERE tenant_id=$1 AND id=$2 AND source='public' AND status IN ('held','proof_pending','approval_pending','correction','confirmed','checked_in')",
   'booking.proof-ready':"SELECT 1 FROM payment_proofs WHERE tenant_id=$1 AND id=$2 AND status='pending'",
   'booking.reschedule-requested':"SELECT 1 FROM reschedules WHERE tenant_id=$1 AND id=$2 AND state='pending' AND hold_until>now()",
   'booking.cancellation-requested':"SELECT 1 FROM cancellation_requests WHERE tenant_id=$1 AND id=$2 AND state='pending'",
  };
  const kind=job.kind,tenant=job.scope_id,subject=job.subject_id;
  if(typeof kind!=='string'||!Object.hasOwn(checks,kind))return true;
  if(typeof tenant!=='string'||typeof subject!=='string')return false;
  return tx(async client=>{await tenantScope(client,tenant);return (await client.query(checks[kind],[tenant,subject])).rowCount>0;},{readOnly:true});
 },createTransport:nodemailer.createTransport});
