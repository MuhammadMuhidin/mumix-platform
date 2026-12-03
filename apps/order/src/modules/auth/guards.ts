import {db,type Tx} from "@/shared/db";
import {digest,tokenPattern} from "./secrets";
import {ssoRequired} from "./admin-sso.mjs";
export type Identity={account_id:string;role:"ADMIN"|"OWNER"|"CASHIER";tenant_id:string|null;must_change_password:boolean;entitled:boolean;sso?:boolean};
export class AccessDenied extends Error {constructor(){super("Akses tidak tersedia.");}}
export async function principal(tx:Tx,token?:string):Promise<Identity|null>{
 if(!token||!tokenPattern.test(token))return null;
 const [actor]=await tx.$queryRaw<Identity[]>`SELECT account_id,role::text,tenant_id,must_change_password,entitled FROM principal(${digest(token)})`;
 if(actor?.role==='ADMIN'){
  const [state]=await tx.$queryRaw<{sso:boolean}[]>`SELECT admin_sso_session(${digest(token)}) AS sso`;
  if(!state||state.sso!==ssoRequired())return null;
  return {...actor,sso:state.sso};
 }
 return actor??null;
}
export async function identity(token?:string){return db("control").$transaction(tx=>principal(tx,token));}
export function adminTask<T>(token:string|undefined,work:(tx:Tx,actor:Identity)=>Promise<T>){
 return db("control").$transaction(async tx=>{
  const actor=await principal(tx,token);
  if(!actor||actor.role!=="ADMIN"||actor.tenant_id||actor.must_change_password)throw new AccessDenied();
  return work(tx,actor);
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
