import {canResendReset} from "@/shared/password-email/recovery.mjs";
import {z} from "zod";
import {adminTask} from "@/modules/auth/guards";
import {customerEmailSchema} from "@/modules/auth/service";
import {hashPassword,opaque} from "@/modules/auth/secrets";
import {isCustomerEmail,passwordRecovery,recoveryOwner} from "@/modules/auth/recovery";
import {validSlug} from "@/modules/tenant/slug";
import {extendSubscription} from "@/modules/subscription/period";
import type {Tx} from "@/shared/db";
import {pageWindow} from "@/shared/pagination";
const requiredNumber=z.string().trim().min(1).pipe(z.coerce.number<string>().int());
const money=requiredNumber.pipe(z.number().min(0).max(1_000_000_000_000));
const regularPrice=z.preprocess(v=>typeof v==="string"&&v.trim()===""?null:v??null,money.nullable());
const planSchema=z.object({name:z.string().trim().min(1).max(100),description:z.string().trim().max(2000),durationDays:requiredNumber.pipe(z.number().min(1).max(3660)),price:money,regularPrice,featured:z.boolean().default(false)});
const validRegularPrice=(v:{regularPrice:number|null;price:number})=>v.regularPrice===null||v.regularPrice>v.price;
const customerSchema=z.strictObject({name:z.string().trim().min(1).max(160),slug:z.string().refine(validSlug),username:customerEmailSchema});
async function event(tx:Tx,actor:string,action:string,resource:string){
 await tx.platformAudit.create({data:{actor_id:actor,action,resource_id:resource}});
}
// Serialize all plan writes before replacing the unique active featured package.
async function lockPlans(tx:Tx){
 await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(713296403::bigint)`;
}
export function createPlan(token:string|undefined,raw:unknown){
 const input=planSchema.refine(validRegularPrice,{path:["regularPrice"],message:"Harga normal harus lebih besar dari harga jual."}).parse(raw);
 return adminTask(token,async(tx,a)=>{
  await lockPlans(tx);
  if(input.featured)await tx.plan.updateMany({where:{featured:true,active:true},data:{featured:false}});
  const plan=await tx.plan.create({data:{name:input.name,description:input.description,duration_days:input.durationDays,price:BigInt(input.price),regular_price:input.regularPrice===null?null:BigInt(input.regularPrice),featured:input.featured}});
  await event(tx,a.account_id,"PLAN_CREATED",plan.id);
 });
}
export function updatePlan(token:string|undefined,raw:unknown){
 const input=planSchema.extend({id:z.uuid(),active:z.boolean()}).refine(validRegularPrice,{path:["regularPrice"],message:"Harga normal harus lebih besar dari harga jual."}).parse(raw);
 return adminTask(token,async(tx,a)=>{
  await lockPlans(tx);
  if(input.featured&&input.active)await tx.plan.updateMany({where:{featured:true,active:true,id:{not:input.id}},data:{featured:false}});
  await tx.plan.update({where:{id:input.id},data:{name:input.name,description:input.description,duration_days:input.durationDays,price:BigInt(input.price),regular_price:input.regularPrice===null?null:BigInt(input.regularPrice),featured:input.featured&&input.active,active:input.active}});
  await event(tx,a.account_id,"PLAN_UPDATED",input.id);
 });
}
async function planForActivation(tx:Tx,id:string){
 const [plan]=await tx.$queryRaw<{id:string;name:string;duration_days:number;price:bigint}[]>`SELECT id,name,duration_days,price FROM plans WHERE id=${id}::uuid AND active FOR SHARE`;
 if(!plan)throw Error("Paket tidak aktif.");
 return plan;
}
export async function createCustomer(token:string|undefined,raw:unknown){
 const input=customerSchema.parse(raw);
 return adminTask(token,async(tx,a)=>{
  const hash=await hashPassword(opaque());
  // Epoch represents an account without an activated subscription; all existing expiry guards deny writes.
  const outlet=await tx.outlet.create({data:{name:input.name,slug:input.slug,subscription_end:new Date(0)}});
  const owner=await tx.account.create({
   data:{tenant_id:outlet.id,username:input.username,password_hash:hash,role:"OWNER",must_change_password:false,password_setup_pending:true},
   select:{id:true},
  });
  if(!await passwordRecovery.issue(tx,{id:owner.id,email:input.username,setupPending:true},"setup"))
   throw Error("Pengaturan kata sandi belum dapat dijadwalkan.");
  await event(tx,a.account_id,"CUSTOMER_CREATED",outlet.id);
  return {email:input.username};
 });
}
function grantSubscription(token:string|undefined,raw:unknown,activation:boolean){
 const input=z.object({tenantId:z.uuid(),planId:z.uuid(),requestKey:z.uuid(),expectedEnd:z.iso.datetime()}).parse(raw);
 return adminTask(token,async(tx,a)=>{
  const [outlet]=await tx.$queryRaw<{id:string;subscription_end:Date;enabled:boolean}[]>`SELECT id,subscription_end,enabled FROM outlets WHERE id=${input.tenantId}::uuid FOR UPDATE`;
  if(!outlet)throw Error("Outlet tidak ditemukan.");
  const prior=await tx.subscription.findUnique({where:{request_key:input.requestKey}});
  if(prior){if(prior.tenant_id!==outlet.id||prior.plan_id!==input.planId)throw Error("Permintaan berbeda.");return;}
  if(!outlet.enabled)throw Error("Outlet tidak aktif.");
  if((outlet.subscription_end.getTime()===0)!==activation||outlet.subscription_end.toISOString()!==input.expectedEnd)throw Error("Status langganan berubah. Muat ulang halaman.");
  const plan=await planForActivation(tx,input.planId);
  const now=new Date(),start=new Date(Math.max(now.getTime(),outlet.subscription_end.getTime())),end=extendSubscription(now,outlet.subscription_end,plan.duration_days);
  await tx.outlet.update({where:{id:outlet.id},data:{subscription_end:end}});
  await tx.subscription.create({data:{tenant_id:outlet.id,plan_id:plan.id,plan_name:plan.name,duration_days:plan.duration_days,price:plan.price,starts_at:start,ends_at:end,admin_id:a.account_id,request_key:input.requestKey}});
  await event(tx,a.account_id,activation?"SUBSCRIPTION_ACTIVATED":"SUBSCRIPTION_RENEWED",outlet.id);
 });
}
export function activateSubscription(token:string|undefined,raw:unknown){return grantSubscription(token,raw,true);}
export function renew(token:string|undefined,raw:unknown){return grantSubscription(token,raw,false);}
export function adminOverview(token:string|undefined,q:unknown="",customerPage=1,historyPage=1){
 return adminTask(token,async tx=>{
  const search=typeof q==="string"?q.trim().slice(0,100):"";
  const where=search?{OR:[{name:{contains:search,mode:"insensitive" as const}},{slug:{contains:search,mode:"insensitive" as const}},{accounts:{some:{role:"OWNER" as const,username:{contains:search,mode:"insensitive" as const}}}}]}:{};
  const [customerCount,historyCount]=await Promise.all([tx.outlet.count({where}),tx.subscription.count({where:{tenant:where}})]);
  const customerWindow=pageWindow(customerPage,customerCount),historyWindow=pageWindow(historyPage,historyCount);
  const [plans,outlets,history]=await Promise.all([
   tx.plan.findMany({orderBy:[{price:"asc"},{duration_days:"asc"},{id:"asc"}]}),
   tx.outlet.findMany({where,select:{id:true,name:true,slug:true,enabled:true,subscription_end:true,accounts:{where:{role:"OWNER"},select:{username:true}}},orderBy:[{created_at:"desc"},{id:"desc"}],skip:customerWindow.skip,take:customerWindow.take}),
   tx.subscription.findMany({where:{tenant:where},select:{id:true,plan_name:true,price:true,starts_at:true,ends_at:true,tenant:{select:{name:true}}},orderBy:[{created_at:"desc"},{id:"desc"}],skip:historyWindow.skip,take:historyWindow.take}),
  ]);
  return {plans,outlets,history,customerWindow,historyWindow};
 });
}

export function manageCustomer(token:string|undefined,raw:unknown){
 const v=z.strictObject({tenantId:z.uuid(),enabled:z.boolean()}).parse(raw);
 return adminTask(token,async(tx,a)=>{
  const [outlet]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM outlets WHERE id=${v.tenantId}::uuid FOR UPDATE`;
  if(!outlet)throw Error("Outlet tidak ditemukan.");
  await tx.outlet.update({where:{id:outlet.id},data:{enabled:v.enabled}});
  if(!v.enabled){
   const owner=await tx.account.findFirst({where:{tenant_id:outlet.id,role:"OWNER"},select:{id:true}});
   if(owner){
    await tx.$queryRaw`SELECT id FROM accounts WHERE id=${owner.id}::uuid FOR UPDATE`;
    await passwordRecovery.revoke(tx,owner.id);
   }
  }
  await event(tx,a.account_id,"OUTLET_STATUS_CHANGED",outlet.id);
 });
}

export function sendCustomerRecovery(token:string|undefined,raw:unknown){
 const v=z.strictObject({tenantId:z.uuid(),email:customerEmailSchema,action:z.enum(["reset","resend_setup","resend_reset"])}).parse(raw);
 return adminTask(token,async(tx,a)=>{
  const owner=await recoveryOwner(tx,{tenantId:v.tenantId});
  if(!owner||owner.email!==v.email)throw Error("RECOVERY_UNAVAILABLE");
  const purpose=v.action==="resend_setup"?"setup":"reset";
  if(owner.setupPending!==(purpose==="setup"))throw Error("RECOVERY_UNAVAILABLE");
  if(v.action==="resend_reset"&&!canResendReset(await passwordRecovery.status(tx,owner.id)))throw Error("RECOVERY_UNAVAILABLE");
  if(!await passwordRecovery.issue(tx,owner,purpose))return false;
  await event(tx,a.account_id,purpose==="setup"?"OWNER_SETUP_QUEUED":"OWNER_RESET_QUEUED",owner.id);
  return true;
 });
}

export function migrateCustomerEmail(token:string|undefined,raw:unknown){
 const v=z.strictObject({tenantId:z.uuid(),username:z.string(),email:customerEmailSchema}).parse(raw);
 return adminTask(token,async(tx,a)=>{
  const [outlet]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM outlets WHERE id=${v.tenantId}::uuid FOR UPDATE`;
  if(!outlet)throw Error("Pelanggan tidak ditemukan.");
  const [owner]=await tx.$queryRaw<{id:string;username:string}[]>`
   SELECT id,username FROM accounts WHERE tenant_id=${outlet.id}::uuid AND role='OWNER' FOR UPDATE`;
  if(!owner||owner.username!==v.username||isCustomerEmail(owner.username))throw Error("Identitas akun berubah.");
  await tx.account.update({where:{id:owner.id},data:{username:v.email}});
  await tx.session.deleteMany({where:{account_id:owner.id}});
  await passwordRecovery.revoke(tx,owner.id);
  await event(tx,a.account_id,"OWNER_EMAIL_MIGRATED",owner.id);
 });
}

export function changeCustomerEmail(token:string|undefined,raw:unknown){
 const v=z.strictObject({tenantId:z.uuid(),username:customerEmailSchema,email:customerEmailSchema}).parse(raw);
 if(v.username===v.email)throw Error("Email baru harus berbeda.");
 return adminTask(token,async(tx,a)=>{
  const owner=await recoveryOwner(tx,{tenantId:v.tenantId});
  if(!owner||owner.email!==v.username)throw Error("Identitas akun berubah.");
  const hash=await hashPassword(opaque());
  await tx.account.update({where:{id:owner.id},data:{username:v.email,password_hash:hash,
   password_setup_pending:true,must_change_password:false,temporary_password_expires_at:null}});
  await tx.session.deleteMany({where:{account_id:owner.id}});
  await passwordRecovery.revoke(tx,owner.id);
  await passwordRecovery.queueEmailChangeNotice(tx,owner.id,owner.email);
  if(!await passwordRecovery.issue(tx,{id:owner.id,email:v.email,setupPending:true},"setup"))
   throw Error("Pengaturan kata sandi belum dapat dijadwalkan.");
  await event(tx,a.account_id,"OWNER_EMAIL_CHANGED",owner.id);
 });
}
