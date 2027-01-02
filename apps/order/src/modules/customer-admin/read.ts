import {adminTask} from "@/modules/auth/guards";
import {isCustomerEmail,passwordRecovery} from "@/modules/auth/recovery";
import {deliveryStatusLabels,emailChangeStatusLabels,passwordStatusLabel} from "@/shared/password-email/recovery.mjs";
import {pageWindow} from "@/shared/pagination";
import {expiryWindow,monthPeriod} from "./reporting";
import {Prisma} from "@/generated/prisma/client";
const query=(raw:unknown)=>typeof raw==="string"?raw.trim().slice(0,100):"";
function outletSearch(raw:unknown){
 const q=query(raw);
 return q?{OR:[{name:{contains:q,mode:"insensitive" as const}},{slug:{contains:q,mode:"insensitive" as const}},{accounts:{some:{role:"OWNER" as const,username:{contains:q,mode:"insensitive" as const}}}}]}:{};
}
const planOrder=[{price:"asc" as const},{duration_days:"asc" as const},{id:"asc" as const}];
export function adminPlans(token:string|undefined,activeOnly=false){
 return adminTask(token,tx=>tx.plan.findMany({where:activeOnly?{active:true}:{},orderBy:planOrder}));
}
export function adminSummary(token:string|undefined){
 return adminTask(token,async tx=>{
  const now=new Date(),soon=expiryWindow(now),period=monthPeriod(undefined,now);
  const [total,active,expiring,pending,expired,disabled,plans,revenue]=await Promise.all([
   tx.outlet.count(),tx.outlet.count({where:{subscription_end:{gt:now}}}),
   tx.outlet.count({where:{subscription_end:{gt:now,lte:soon}}}),
   tx.outlet.count({where:{subscription_end:new Date(0)}}),tx.outlet.count({where:{subscription_end:{gt:new Date(0),lte:now}}}),
   tx.outlet.count({where:{enabled:false}}),tx.plan.count({where:{active:true}}),
   tx.subscription.aggregate({where:{created_at:{gte:period.start,lt:period.end}},_sum:{price:true}})
  ]);
  return {total,active,expiring,pending,expired,disabled,plans,revenue:revenue._sum.price??0n,month:period.month};
 });
}
export function signupSetting(token:string|undefined){
 return adminTask(token,async tx=>{
  const [row]=await tx.$queryRaw<{enabled:boolean}[]>`SELECT enabled FROM signup_settings WHERE singleton=true`;
  if(!row)throw Error("SIGNUP_SETTINGS_MISSING");
  return row.enabled;
 });
}
export function adminTrials(token:string|undefined){
 return adminTask(token,tx=>tx.$queryRaw<{name:string;slug:string;started_at:Date;ends_at:Date;subscription_end:Date}[]>`
  SELECT o.name,o.slug,t.started_at,t.ends_at,o.subscription_end FROM signup_trials t
  JOIN outlets o ON o.id=t.tenant_id ORDER BY t.started_at DESC LIMIT 50`);
}
export function adminCustomers(token:string|undefined,q:unknown,status:unknown,page:number,account:unknown=undefined){
 return adminTask(token,async tx=>{
  const now=new Date(),soon=expiryWindow(now);
  const filter=status==="aktif"?{subscription_end:{gt:now}}:status==="segera"?{subscription_end:{gt:now,lte:soon}}:status==="menunggu"?{subscription_end:new Date(0)}:status==="kedaluwarsa"?{subscription_end:{gt:new Date(0),lte:now}}:{};
  const accountFilter=account==="aktif"?{enabled:true}:account==="nonaktif"||status==="nonaktif"?{enabled:false}:{};
  const where={...outletSearch(q),...filter,...accountFilter};
  const window=pageWindow(page,await tx.outlet.count({where}));
  const [outlets,plans]=await Promise.all([
   tx.outlet.findMany({where,select:{id:true,name:true,slug:true,enabled:true,subscription_end:true,accounts:{where:{role:"OWNER"},select:{id:true,username:true,active:true,password_setup_pending:true,email_verified_at:true,password_updated_at:true}},subscriptions:{take:1,orderBy:[{created_at:"desc"},{id:"desc"}],select:{plan_name:true}}},orderBy:[{created_at:"desc"},{id:"desc"}],skip:window.skip,take:window.take}),
   tx.plan.findMany({where:{active:true},orderBy:planOrder})
  ]);
  const ids=outlets.flatMap(outlet=>outlet.accounts.map(account=>account.id));
  const trials=outlets.length?await tx.$queryRaw<{tenant_id:string;ends_at:Date}[]>`
   SELECT tenant_id,ends_at FROM signup_trials WHERE tenant_id IN (${Prisma.join(outlets.map(o=>Prisma.sql`${o.id}::uuid`))})`:[];
  const trialByTenant=new Map(trials.map(t=>[t.tenant_id,t]));
  const statuses=await passwordRecovery.statuses(tx,ids);
  const emailChanges=await passwordRecovery.emailStatuses(tx,ids);
  return {outlets:outlets.map(outlet=>({
   ...outlet,
   subscriptions:outlet.subscriptions.length?outlet.subscriptions:trialByTenant.has(outlet.id)
    ?[{plan_name:trialByTenant.get(outlet.id)!.ends_at>now?"Uji coba aktif":"Uji coba berakhir"}]:[],
   accounts:outlet.accounts.map(account=>{
    const delivery=statuses.get(account.id),change=emailChanges.get(account.id);
    const passwordLabel=passwordStatusLabel(delivery,account.password_setup_pending,Boolean(account.password_updated_at));
    return {
     passwordLabel,username:account.username,active:account.active,setupPending:account.password_setup_pending,
     hasEmail:isCustomerEmail(account.username),emailVerified:!!account.email_verified_at,emailChange:change?{...change,label:emailChangeStatusLabels[change.status],smtpLabel:deliveryStatusLabels[change.smtpStatus]}:null,
     delivery:delivery?{purpose:delivery.purpose,status:delivery.status,label:passwordStatusLabel(delivery,account.password_setup_pending),smtpLabel:deliveryStatusLabels[delivery.smtpStatus]}:null,
    };
   }),
  })),plans,window};
 });
}
export function adminMonitoring(token:string|undefined,q:unknown,page:number){
 return adminTask(token,async tx=>{
  const search=query(q);
  const where=search?{action:{contains:search,mode:"insensitive" as const}}:{};
  const totals=await tx.auditEvent.aggregate({where,_count:{_all:true}});
  const window=pageWindow(page,totals._count._all);
  const rows=await tx.auditEvent.findMany({where,select:{id:true,action:true,details:true,created_at:true,actor:{select:{username:true}}},orderBy:[{created_at:"desc"},{id:"desc"}],skip:window.skip,take:window.take});
  return {rows,window};
 });
 }

export function adminHistory(token:string|undefined,q:unknown,month:unknown,page:number,exportAll=false){
 return adminTask(token,async tx=>{
  const period=monthPeriod(month);
  const where={tenant:outletSearch(q),created_at:{gte:period.start,lt:period.end}};
  const totals=await tx.subscription.aggregate({where,_sum:{price:true},_count:{_all:true}});
  const window=pageWindow(page,totals._count._all);
  if(exportAll&&window.count>10000)throw new RangeError("Export limit");
  const rows=await tx.subscription.findMany({where,select:{id:true,plan_name:true,price:true,created_at:true,starts_at:true,ends_at:true,tenant:{select:{name:true,slug:true}}},orderBy:[{created_at:"desc"},{id:"desc"}],skip:exportAll?0:window.skip,take:exportAll?10001:window.take});
  if(exportAll&&rows.length>10000)throw new RangeError("Export limit");
  return {rows,window,month:period.month,total:totals._sum.price??0n};
 });
}
