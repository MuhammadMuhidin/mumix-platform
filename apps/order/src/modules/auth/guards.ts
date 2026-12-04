import {db,type Tx} from "@/shared/db";
import {digest,tokenPattern} from "./secrets";
export type Identity={account_id:string;role:"ADMIN"|"OWNER"|"CASHIER";tenant_id:string|null;must_change_password:boolean;entitled:boolean};
export class AccessDenied extends Error {constructor(){super("Akses tidak tersedia.");}}
export async function principal(tx:Tx,token?:string):Promise<Identity|null>{
 if(!token||!tokenPattern.test(token))return null;
 const [actor]=await tx.$queryRaw<Identity[]>`SELECT account_id,role::text,tenant_id,must_change_password,entitled FROM principal(${digest(token)})`;
 return actor??null;
}
export async function identity(token?:string){return db("control").$transaction(tx=>principal(tx,token));}
export async function lockSession(tx:Tx,tokenHash:string,accountId:string){
 const [session]=await tx.$queryRaw<{totp_verified:boolean}[]>`SELECT totp_verified FROM lock_order_session(${tokenHash},${accountId}::uuid)`;
 return session??null;
}
export function adminTask<T>(token:string|undefined,work:(tx:Tx,actor:Identity)=>Promise<T>){
 return db("control").$transaction(async tx=>{
  const actor=await principal(tx,token);
  if(!actor||actor.role!=="ADMIN"||actor.tenant_id||actor.must_change_password||!token)throw new AccessDenied();
  // Serialize admin operations with factor changes, password resets and logout.
  await tx.$queryRaw`SELECT id FROM accounts WHERE id=${actor.account_id}::uuid FOR SHARE`;
  const locked=await lockSession(tx,digest(token),actor.account_id);
  const current=await principal(tx,token);
  if(!locked||!current||current.account_id!==actor.account_id||current.role!=="ADMIN"||current.tenant_id||current.must_change_password)throw new AccessDenied();
  return work(tx,current);
 });
}
export function tenantTask<T>(token:string|undefined,options:{write?:boolean;owner?:boolean},work:(tx:Tx,actor:Identity&{tenant_id:string})=>Promise<T>){
 return db("tenant").$transaction(async tx=>{
  const actor=await principal(tx,token);
  if(!actor||actor.role==="ADMIN"||!actor.tenant_id||actor.must_change_password||
      (options.owner&&actor.role!=="OWNER")||(options.write&&!actor.entitled))throw new AccessDenied();
  await tx.$queryRaw`SELECT set_config('mumix.tenant_id',${actor.tenant_id},true)`;
  if(options.write){const [locked]=await tx.$queryRaw<{ok:boolean}[]>`SELECT lock_operational_outlet(${actor.tenant_id}::uuid) AS ok`;if(!locked?.ok)throw new AccessDenied();
   const current=await principal(tx,token);
   if(!current||current.account_id!==actor.account_id||current.tenant_id!==actor.tenant_id||current.role!==actor.role||current.must_change_password||!current.entitled)throw new AccessDenied();
  }
  return work(tx,{...actor,tenant_id:actor.tenant_id});
 });
}
