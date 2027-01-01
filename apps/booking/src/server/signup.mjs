import nodemailer from 'nodemailer';
import {createSignup,slugCandidate} from '../shared/password-email/signup.mjs';
import {controlTx,db,audit} from './db.mjs';
import {token,digest,hashPassword,SESSION_SECONDS} from './auth.mjs';

const reservedSlugs=new Set(['admin','login','dashboard','api','health','status','assets','preview','_next','register','paket','faq']);

async function insertTenant(c,name,endsAt){
 for(let attempt=0;attempt<8;attempt++){
  const slug=slugCandidate(name,attempt);
  if(reservedSlugs.has(slug))continue;
  // The slug stays editable until the owner publishes.
  const {rows}=await c.query('INSERT INTO tenants(name,slug,expires_at) VALUES($1,$2,$3::timestamptz) ON CONFLICT (slug) DO NOTHING RETURNING id',[name,slug,endsAt]);
  if(rows[0])return rows[0].id;
 }
 throw new Error('SIGNUP_SLUG_EXHAUSTED');
}
async function createTrial(c,{email,passwordHash,name,days}){
 const {rows:[period]}=await c.query("SELECT now()::text AS started_at,(now()+($1::integer*interval '1 day'))::text AS ends_at",[days]);
 const tenantId=await insertTenant(c,name,period.ends_at);
 const {rows:[owner]}=await c.query(`INSERT INTO accounts(tenant_id,role,username,password_hash,password_setup_pending,email_verified_at,password_updated_at)
  VALUES($1,'owner',$2,$3,false,clock_timestamp(),clock_timestamp()) RETURNING id`,[tenantId,email,passwordHash]);
 // Schedule expiry notices directly; an expires_at update would send a paid-activation email.
 await c.query('SELECT schedule_subscription_notifications($1,$2::timestamptz)',[tenantId,period.ends_at]);
 await audit(c,tenantId,owner.id,'trial_signup',tenantId);
 const session=token();
 await c.query("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+($3::integer*interval '1 second'))",[digest(session),owner.id,SESSION_SECONDS]);
 return {tenantId,session,startedAt:period.started_at,endsAt:period.ends_at};
}

export const signup=createSignup({
 product:'booking',
 origin:()=>process.env.APP_ORIGIN,
 transaction:controlTx,
 query:async(c,sql,values)=>(await c.query(sql,values)).rows,
 emailTaken:async(c,email)=>Boolean((await c.query('SELECT 1 FROM accounts WHERE username=$1',[email])).rowCount),
 createTrial,
 hashPassword,
 requireName:true,
 createTransport:nodemailer.createTransport,
});
export async function signupEnabled(){
 const {rows}=await db().query('SELECT enabled FROM signup_settings WHERE singleton=true');
 return rows[0]?.enabled===true;
}
// A self-registered business stays a trial until its first paid subscription is recorded.
export async function onTrial(tenantId){
 const {rowCount}=await db().query('SELECT 1 FROM signup_trials st WHERE st.tenant_id=$1 AND NOT EXISTS(SELECT 1 FROM subscriptions s WHERE s.tenant_id=$1)',[tenantId]);
 return rowCount>0;
}
