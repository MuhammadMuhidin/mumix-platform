import nodemailer from 'nodemailer';
import {createRecovery,normalizeEmail} from '../shared/password-email/recovery.mjs';
import {hashPassword} from './auth.mjs';
import {tx,audit} from './db.mjs';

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
async function recoveryOwner(client,{accountId,email}){
 if(email&&email.length>maximumEmailLength)return null;
 const candidate=(await client.query(accountId?
  "SELECT id,tenant_id FROM accounts WHERE role='owner' AND id=$1":
  "SELECT id,tenant_id FROM accounts WHERE role='owner' AND username=$1",[accountId??email])).rows[0];
 if(!candidate)return null;
 const tenant=(await client.query('SELECT suspension FROM tenants WHERE id=$1 FOR UPDATE',[candidate.tenant_id])).rows[0];
 if(!tenant||tenant.suspension==='blocked')return null;
 const account=(await client.query(`
  SELECT id,tenant_id,username AS email,password_setup_pending AS "setupPending" FROM accounts
  WHERE id=$1 AND tenant_id=$2 AND role='owner' AND active FOR UPDATE`,[candidate.id,candidate.tenant_id])).rows[0];
 if(!account||(email&&account.email!==email)||!isCustomerEmail(account.email))return null;
 return account;
}

export const passwordRecovery=createRecovery({
 product:'booking',
 origin:()=>process.env.APP_ORIGIN,
 passwordPath:'/login/pengaturan-kata-sandi',
 transaction:tx,
 async query(client,sql,values){return (await client.query(sql,values)).rows;},
 findAccount:recoveryOwner,
 hashPassword,
 async updatePassword(client,account,passwordHash){
  const {rows:[owner]}=await client.query(`UPDATE accounts SET password_hash=$2,must_change_password=false,
   temporary_password_expires_at=NULL,password_setup_pending=false WHERE id=$1 RETURNING tenant_id`,[account.id,passwordHash]);
  await client.query('DELETE FROM sessions WHERE account_id=$1',[account.id]);
  await audit(client,owner.tenant_id,account.id,'owner_password_recovered',account.id);
 },
 createTransport:nodemailer.createTransport,
});
