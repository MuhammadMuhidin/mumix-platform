import {resolveHistoryDate,HISTORY_PAGE_SIZE} from "@/modules/payment/history-date";
import {z} from "zod";
import {tenantTask,AccessDenied} from "@/modules/auth/guards";
import {digest} from "@/modules/auth/secrets";
import type {Tx} from "@/shared/db";
import {pageWindow} from "@/shared/pagination";
import type {Prisma} from "@/generated/prisma/client";
const uuid=z.uuid();
const input=z.discriminatedUnion("action",[
 z.object({action:z.literal("reserve"),orderId:uuid}),
 z.object({action:z.literal("release"),orderId:uuid}),
 z.object({action:z.literal("start"),orderId:uuid,version:z.coerce.number().int().positive(),methodId:uuid,confirmed:z.literal(true)}),
 z.object({action:z.literal("confirm"),orderId:uuid,methodId:uuid,key:uuid,tendered:z.string().regex(/^\d{1,13}$/).transform(Number).refine(n=>n<=1_000_000_000_000),confirmed:z.literal(true)}),
 z.object({action:z.literal("cancel"),orderId:uuid,reason:z.string().trim().min(1).max(500)}),
 z.object({action:z.literal("recover"),orderId:uuid,key:uuid,tendered:z.string().regex(/^\d{1,13}$/).transform(Number).refine(n=>n<=1e12),reason:z.string().trim().min(1).max(500),confirmed:z.literal(true)}),
 z.object({action:z.literal("reconcile"),orderId:uuid,key:uuid,reason:z.string().trim().min(1).max(500),confirmed:z.literal(true)}),
]);
const lease=(token:string,orderId:string)=>digest("order-checkout:"+token+":"+orderId);
export function paymentAction(token:string|undefined,raw:unknown){
 const v=input.parse(raw);
 if(!token)throw new AccessDenied();
 return tenantTask(token,{write:!["confirm","release","reconcile","recover"].includes(v.action),owner:v.action==="reconcile"||v.action==="recover"},async(tx,a)=>{
  const t=a.tenant_id,u=a.account_id,h=lease(token,v.orderId);
  let result:{ok:boolean}[];
  switch(v.action){
   case "reserve":result=await tx.$queryRaw`SELECT reserve_checkout(${t}::uuid,${v.orderId}::uuid,${u}::uuid,${h}) AS ok`;break;
   case "release":result=await tx.$queryRaw`SELECT release_checkout(${t}::uuid,${v.orderId}::uuid,${u}::uuid,${h}) AS ok`;break;
   case "start":result=await tx.$queryRaw`SELECT start_payment(${t}::uuid,${v.orderId}::uuid,${u}::uuid,${h},${v.version}::int,${v.methodId}::uuid) AS ok`;break;
   case "confirm":result=await tx.$queryRaw`SELECT confirm_checkout(${t}::uuid,${v.orderId}::uuid,${u}::uuid,${h},${v.key}::uuid,${v.methodId}::uuid,${BigInt(v.tendered)}) AS ok`;break;
   case "cancel":result=await tx.$queryRaw`SELECT cancel_pending(${t}::uuid,${v.orderId}::uuid,${u}::uuid,${v.reason}) AS ok`;break;
   case "recover":result=await tx.$queryRaw`SELECT reconcile_received_payment(${t}::uuid,${v.orderId}::uuid,${u}::uuid,${v.key}::uuid,${BigInt(v.tendered)},${v.reason}) AS ok`;break;
   case "reconcile":result=await tx.$queryRaw`SELECT reconcile_no_payment(${t}::uuid,${v.orderId}::uuid,${u}::uuid,${v.key}::uuid,${v.reason}) AS ok`;break;
  }
  if(!result[0]?.ok)throw Error("Status pesanan berubah atau akses ditolak.");
 });
}
async function expire(tx:Tx,t:string){await tx.$queryRaw`SELECT expire_pending(${t}::uuid)`;}
export function queue(token:string|undefined,search:unknown,pendingPage=1,historyPage=1,historyDate?:unknown,view:"all"|"pending"|"history"="all"){
 return tenantTask(token,{},async(tx,a)=>{
  const t=a.tenant_id;
  await expire(tx,t);
  const filter=typeof search==="string"?search.trim().slice(0,100):"";
  const where=filter?{OR:[{guest_name:{contains:filter,mode:"insensitive" as const}},{table_name:{contains:filter,mode:"insensitive" as const}},...(/^\d{1,12}$/.test(filter)?[{number:BigInt(filter)}]:[])]}:{};
  const pendingWhere:Prisma.OrderWhereInput={tenant_id:t,status:"PENDING",...(!a.entitled?{payment_started_at:{not:null}}:{}),...where};
  const [outlet]=await tx.$queryRaw<{timezone:string;today:string;yesterday:string}[]>`SELECT timezone,to_char(statement_timestamp() AT TIME ZONE timezone,'YYYY-MM-DD') AS today,to_char((statement_timestamp() AT TIME ZONE timezone)::date-1,'YYYY-MM-DD') AS yesterday FROM outlets WHERE id=${t}::uuid`;
  const selectedDate=resolveHistoryDate(historyDate,outlet.today,outlet.yesterday);
  const historyWhere:Prisma.OrderWhereInput={tenant_id:t,business_date:new Date(selectedDate+"T00:00:00Z"),status:{not:"PENDING"},...(a.role==="CASHIER"?{paid_by:a.account_id}:{}),...where};
  const [pendingCount,historyCount,latest,historySummary]=await Promise.all([tx.order.count({where:pendingWhere}),view==="pending"?Promise.resolve(0):tx.order.count({where:historyWhere}),tx.order.findFirst({where:{tenant_id:t},orderBy:[{created_at:"desc"},{id:"desc"}],select:{created_at:true,id:true}}),view==="pending"?Promise.resolve({_count:0,_sum:{total:0n}}):tx.order.aggregate({where:{...historyWhere,status:"PAID"},_count:true,_sum:{total:true}})]);
  const pendingWindow=pageWindow(pendingPage,pendingCount),historyWindow=pageWindow(historyPage,historyCount,HISTORY_PAGE_SIZE);
  const pending=view==="history"?[]:await tx.order.findMany({where:pendingWhere,select:{id:true,number:true,table_name:true,guest_name:true,total:true,created_at:true,expires_at:true,lock_owner:true,payment_started_at:true},orderBy:[{created_at:"asc"},{id:"asc"}],skip:pendingWindow.skip,take:pendingWindow.take});
  const history=view==="pending"?[]:await tx.order.findMany({where:historyWhere,select:{id:true,number:true,table_name:true,guest_name:true,total:true,status:true,created_at:true,paid_at:true},orderBy:[{created_at:"desc"},{id:"desc"}],skip:historyWindow.skip,take:historyWindow.take});
  return {pending,history,pendingWindow,historyWindow,historySummary,selectedDate,today:outlet.today,yesterday:outlet.yesterday,latest:latest?latest.created_at.toISOString()+":"+latest.id:null,actor:a,timezone:outlet.timezone};
 });
}
export function orderDetail(token:string|undefined,id:string){
 uuid.parse(id);
 return tenantTask(token,{},async(tx,a)=>{
  await expire(tx,a.tenant_id);
  const order=await tx.order.findFirst({where:{tenant_id:a.tenant_id,id,...(a.role==="CASHIER"?{OR:[{status:"PENDING"},{paid_by:a.account_id}]}:{})},include:{lines:true,outlet:{select:{name:true,timezone:true}}}});
  if(!order)throw new AccessDenied();
  const settings=await tx.outletSettings.findUniqueOrThrow({where:{tenant_id:a.tenant_id}});
  const methods=await tx.paymentMethod.findMany({where:{tenant_id:a.tenant_id,active:true,archived_at:null},orderBy:{name:"asc"}});
  const own=Boolean(token&&order.lock_owner===a.account_id&&order.lock_token_hash===lease(token,id));
  return {order,settings,methods,actor:a,own};
 });
}
