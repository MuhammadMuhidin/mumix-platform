import nodemailer from "nodemailer";
import {Prisma} from "@/generated/prisma/client";
import {config} from "@/shared/config";
import {db,type Tx} from "@/shared/db";
import {createRecovery,normalizeEmail} from "@/shared/password-email/recovery.mjs";
import {hashPassword} from "./secrets";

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
function query(tx:Tx,statement:string,values:(string|number|Date)[]){
  const parts=statement.split(/\$(\d+)/);
  const parameters=parts.filter((_,index)=>index%2===1).map(index=>values[Number(index)-1]);
  const strings=parts.filter((_,index)=>index%2===0);
  return tx.$queryRaw<Record<string,unknown>[]>(Prisma.sql(strings,...parameters));
}

export async function recoveryOwner(tx:Tx,{accountId,email,tenantId}:{
  accountId?:string;email?:string;tenantId?:string;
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
  const [account]=await tx.$queryRaw<{id:string;email:string;setupPending:boolean}[]>`
    SELECT id,username AS email,password_setup_pending AS "setupPending" FROM accounts
    WHERE id=${candidate.id}::uuid AND tenant_id=${candidate.tenant_id}::uuid AND role='OWNER' AND active
    FOR UPDATE`;
  if(!account||(email&&account.email!==email)||!isCustomerEmail(account.email)) return null;
  return account;
}

export const passwordRecovery=createRecovery({
  product:"order",
  origin:()=>config().APP_ORIGIN,
  passwordPath:"/login/pengaturan-kata-sandi",
  transaction:<T>(work:(tx:Tx)=>Promise<T>)=>db("control").$transaction(work),
  query,
  findAccount:recoveryOwner,
  passwordAllowed:(account,password)=>password!==account.email,
  hashPassword,
  async updatePassword(tx:Tx,account:{id:string},passwordHash:string){
    await tx.account.update({where:{id:account.id},data:{
      password_hash:passwordHash,must_change_password:false,password_setup_pending:false,
    }});
    await tx.session.deleteMany({where:{account_id:account.id}});
    await tx.platformAudit.create({data:{
      actor_id:account.id,action:"OWNER_PASSWORD_RECOVERED",resource_id:account.id,
    }});
  },
  createTransport:nodemailer.createTransport,
});
