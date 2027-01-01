import {createNotificationWorker} from "@/shared/password-email/notification-worker.mjs";
import nodemailer from "nodemailer";
import {Prisma} from "@/generated/prisma/client";
import {config} from "@/shared/config";
import {db,type Tx} from "@/shared/db";
import {bindQueryParameters,createRecovery,normalizeEmail} from "@/shared/password-email/recovery.mjs";
import {hashPassword,passwordMatches} from "./secrets";

const maximumEmailLength=120;
export const customerEmail=(value:unknown)=>{
  const email=normalizeEmail(value);
  if(email.length>maximumEmailLength) throw Error("INVALID_EMAIL");
  return email;
};

export function isCustomerEmail(value:unknown){
  try{customerEmail(value);return true;}catch{return false;}
}

// The shared adapter sends SQL with numbered value placeholders through Prisma's SQL tag.
export function query(tx:Tx,statement:string,values:(string|number|Date)[]){
  const {strings,parameters}=bindQueryParameters(statement,values);
  return tx.$queryRaw<Record<string,unknown>[]>(Prisma.sql(strings,...parameters));
}

export async function recoveryOwner(tx:Tx,{accountId,email,tenantId,allowLegacy=false}:{
  accountId?:string;email?:string;tenantId?:string;allowLegacy?:boolean;
}){
  if(!accountId&&!email&&!tenantId) return null;
  if(email&&email.length>maximumEmailLength) return null;
  const selector=accountId?Prisma.sql`id=${accountId}::uuid`:
    tenantId?Prisma.sql`tenant_id=${tenantId}::uuid`:Prisma.sql`username=${email}`;
  const [candidate]=await tx.$queryRaw<{id:string;tenant_id:string}[]>`
    SELECT id,tenant_id FROM accounts WHERE role='OWNER' AND ${selector}`;
  if(!candidate) return null;
  const [outlet]=await tx.$queryRaw<{enabled:boolean}[]>`
    SELECT enabled FROM outlets WHERE id=${candidate.tenant_id}::uuid FOR UPDATE`;
  if(!outlet?.enabled) return null;
  const [account]=await tx.$queryRaw<{id:string;email:string;setupPending:boolean;passwordHash:string}[]>`
    SELECT id,username AS email,password_hash AS "passwordHash",password_setup_pending AS "setupPending" FROM accounts
    WHERE id=${candidate.id}::uuid AND tenant_id=${candidate.tenant_id}::uuid AND role='OWNER' AND active
    FOR UPDATE`;
  if(!account||(email&&account.email!==email)||(!allowLegacy&&!isCustomerEmail(account.email))) return null;
  return account;
}

export const passwordRecovery=createRecovery({
  product:"order",
  origin:()=>config().APP_ORIGIN,
  passwordPath:"/login/pengaturan-kata-sandi",
  transaction:<T>(work:(tx:Tx)=>Promise<T>)=>db("control").$transaction(work),
  query,
  findAccount:recoveryOwner,
  async passwordAllowed(account,password){
    return password!==account.email && !await passwordMatches(account.passwordHash??null,password);
  },
  emailChange:{
    path:"/login/konfirmasi-email",
    findAccount:(tx,accountId)=>recoveryOwner(tx,{accountId,allowLegacy:true}),
    async inUse(tx,email){return Boolean(await tx.account.findUnique({where:{username:email},select:{id:true}}));},
    async update(tx,account,email){
      await tx.account.update({where:{id:account.id},data:{username:email,email_verified_at:new Date()}});
      await tx.session.deleteMany({where:{account_id:account.id}});
      await tx.platformAudit.create({data:{actor_id:account.id,action:"OWNER_EMAIL_CONFIRMED",resource_id:account.id}});
    },
  },
  hashPassword,
  async updatePassword(tx:Tx,account:{id:string},passwordHash:string,purpose){
    await tx.account.update({where:{id:account.id},data:{
      password_hash:passwordHash,must_change_password:false,password_setup_pending:false,
      ...(purpose==="setup"?{email_verified_at:new Date()}:{password_updated_at:new Date()}),
    }});
    await tx.session.deleteMany({where:{account_id:account.id}});
    await tx.platformAudit.create({data:{
      actor_id:account.id,action:"OWNER_PASSWORD_RECOVERED",resource_id:account.id,
    }});
  },
  createTransport:nodemailer.createTransport,
});

export const notificationWorker=createNotificationWorker({product:"order",transaction:<T>(work:(tx:Tx)=>Promise<T>)=>db("control").$transaction(work),query,createTransport:nodemailer.createTransport});
