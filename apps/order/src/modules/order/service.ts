import {z} from "zod";
import {db,type Tx} from "@/shared/db";
import {tenantTask,AccessDenied} from "@/modules/auth/guards";
import {digest,tokenPattern} from "@/modules/auth/secrets";
import {validSlug} from "@/modules/tenant/slug";
import {isOpen} from "@/modules/tenant/hours";
import {calculateTotals,type FeePolicy} from "./pricing";
import {findSnapshot} from "./snapshot";
import {orderInput,type OrderInput,type Catalog} from "./input";
import {Prisma} from "@/generated/prisma/client";
export class OrderNotFound extends Error {}
const missing=()=>new OrderNotFound("Pesanan atau meja tidak tersedia.");
type TableScope={tenant_id:string;table_id:string};
async function resolve(tx:Tx,slug:string,token:string){
 if(!validSlug(slug)||!tokenPattern.test(token))throw missing();
 const [scope]=await tx.$queryRaw<TableScope[]>`SELECT * FROM resolve_table(${slug},${digest(token)})`;
 if(!scope)throw missing();
 await tx.$queryRaw`SELECT set_config('mumix.tenant_id',${scope.tenant_id},true)`;
 return scope;
}
async function publicTask<T>(slug:string,token:string,write:boolean,work:(tx:Tx,scope:TableScope)=>Promise<T>){
 return db("tenant").$transaction(async tx=>{
  const scope=await resolve(tx,slug,token);
  if(write){
   const [lock]=await tx.$queryRaw<{ok:boolean}[]>`SELECT lock_operational_outlet(${scope.tenant_id}::uuid) AS ok`;
   if(!lock?.ok)throw missing();
   const current=await resolve(tx,slug,token);
   if(current.table_id!==scope.table_id||current.tenant_id!==scope.tenant_id)throw missing();
  }
  return work(tx,scope);
 });
}
async function details(tx:Tx,t:string){
 const [outlet]=await tx.$queryRaw<{name:string;timezone:string}[]>`SELECT name,timezone FROM outlets WHERE id=${t}::uuid`;
 if(!outlet)throw missing();
 const settings=await tx.outletSettings.findUniqueOrThrow({where:{tenant_id:t}});
 const hours=await tx.openingHours.findMany({where:{tenant_id:t}});
 const [local]=await tx.$queryRaw<{business_date:string;weekday:number;minute:number}[]>`WITH local AS (SELECT clock_timestamp() AT TIME ZONE ${outlet.timezone} AS ts) SELECT to_char(ts,'YYYY-MM-DD') AS business_date,extract(dow FROM ts)::int AS weekday,(extract(hour FROM ts)*60+extract(minute FROM ts))::int AS minute FROM local`;
 const policy:FeePolicy={serviceBps:settings.service_bps,taxBps:settings.tax_bps,taxBase:settings.tax_base==="SUBTOTAL_WITH_SERVICE"?"SUBTOTAL_WITH_SERVICE":"SUBTOTAL"};
 const open=isOpen(hours.map(h=>({weekday:h.weekday,openMinute:h.open_minute,closeMinute:h.close_minute,allDay:h.all_day})),local.weekday,local.minute,settings.paused);
 return {outlet,settings,local,policy,open};
}
async function readCatalog(tx:Tx,t:string,tableName:string):Promise<Catalog>{
 const d=await details(tx,t);
 const menus=await tx.menuItem.findMany({where:{tenant_id:t,active:true,archived_at:null,category:{archived_at:null}},include:{category:true,options:{where:{active:true,archived_at:null},orderBy:{name:"asc"}}},orderBy:[{category:{name:"asc"}},{name:"asc"}],take:500});
 return {name:d.outlet.name,tableName,open:d.open,policy:d.policy,items:menus.map(m=>({id:m.id,name:m.name,description:m.description,hasPhoto:Boolean(m.photo_key),category:m.category.name,price:Number(m.price),available:m.available,options:m.options.map(o=>({id:o.id,name:o.name,kind:o.kind==="VARIANT"?"VARIANT":"ADDITION",price:Number(o.price),available:o.available}))}))};
}
export function publicCatalog(slug:string,token:string){
 return publicTask(slug,token,false,async(tx,s)=>{
  const table=await tx.diningTable.findFirstOrThrow({where:{tenant_id:s.tenant_id,id:s.table_id,active:true,archived_at:null},select:{name:true}});
  return readCatalog(tx,s.tenant_id,table.name);
 });
}
export function cashierCatalog(token:string|undefined){
 return tenantTask(token,{write:true},async(tx,a)=>{
  const tables=await tx.diningTable.findMany({where:{tenant_id:a.tenant_id,active:true,archived_at:null},select:{id:true,name:true},orderBy:{name:"asc"}});
  return {catalog:await readCatalog(tx,a.tenant_id,"Kasir"),tables};
 });
}
async function pricedLines(tx:Tx,t:string,input:OrderInput){
 const menus=await tx.menuItem.findMany({where:{tenant_id:t,id:{in:input.lines.map(l=>l.menuId)},active:true,available:true,archived_at:null,category:{archived_at:null}},include:{options:{where:{active:true,archived_at:null}}}});
 return input.lines.map(line=>{
  const menu=menus.find(m=>m.id===line.menuId);
  if(!menu)throw Error("Menu tidak tersedia.");
  const variants=menu.options.filter(o=>o.kind==="VARIANT");
  const variant=variants.find(o=>o.id===line.variantId&&o.available);
  if((variants.length>0&&!variant)||(variants.length===0&&line.variantId))throw Error("Variasi tidak tersedia.");
  const additions=line.additionIds.map(id=>{
   const found=menu.options.find(o=>o.id===id&&o.kind==="ADDITION"&&o.available);
   if(!found)throw Error("Tambahan tidak tersedia.");
   return {id:found.id,name:found.name,price:Number(found.price)};
  });
  const unitPrice=Number(variant?.price??menu.price);
  const totalUnit=unitPrice+additions.reduce((sum,o)=>sum+o.price,0);
  return {unitPrice,quantity:line.quantity,additions:additions.map(o=>o.price),snapshot:{menu_id:menu.id,menu_name:menu.name,variant_name:variant?.name??null,variant_id:variant?.id??null,option_ids:additions.map(o=>o.id),additions,quantity:line.quantity,note:line.note||null,unit_price:BigInt(totalUnit),line_total:BigInt(totalUnit)*BigInt(line.quantity)}};
 });
}
async function create(tx:Tx,t:string,tableId:string|null,source:"QR"|"CASHIER",input:OrderInput,actor?:string){
 if(input.lines.some(l=>l.lineId))throw Error("Baris lama tidak diizinkan pada pesanan baru.");
 const fingerprint=digest(JSON.stringify({source,tableId,actor:actor??null,lines:input.lines,guestName:input.guestName,expectedTotal:input.expectedTotal}));
 const prior=await tx.order.findFirst({where:{tenant_id:t,request_key:input.requestKey},select:{public_token_hash:true,request_fingerprint:true,id:true}});
 if(prior){
  if(prior.public_token_hash!==digest(input.receiptToken)||prior.request_fingerprint!==fingerprint)throw Error("Permintaan duplikat berbeda.");
  return {id:prior.id};
 }
 const d=await details(tx,t);
 if(!d.open)throw Error("Pemesanan sedang ditutup.");
 const table=tableId?await tx.diningTable.findFirst({where:{tenant_id:t,id:tableId,active:true,archived_at:null},select:{id:true,name:true}}):null;
 if(tableId&&!table)throw missing();
 const lines=await pricedLines(tx,t,input);
 const totals=calculateTotals(lines,d.policy);
 if(totals.total!==input.expectedTotal)throw Error("Harga berubah. Muat ulang menu.");
 const [sequence]=await tx.$queryRaw<{number:bigint}[]>`SELECT next_order_number(${t}::uuid,${d.local.business_date}::date) AS number`;
 // Explicit INSERT columns preserve the least-privilege checkout transition grants.
 const [o]=await tx.$queryRaw<{id:string}[]>`INSERT INTO orders(tenant_id,business_date,number,table_id,table_name,source,guest_name,public_token_hash,request_key,request_fingerprint,expires_at,subtotal,service_fee,tax,total,service_bps,tax_bps,tax_base)
 VALUES(${t}::uuid,${d.local.business_date}::date,${sequence.number},${tableId}::uuid,${table?.name??"Bawa pulang"},${source}::order_source,${input.guestName||null},${digest(input.receiptToken)},${input.requestKey}::uuid,${fingerprint},clock_timestamp()+make_interval(mins=>${d.settings.expiry_minutes}::int),${BigInt(totals.subtotal)},${BigInt(totals.serviceFee)},${BigInt(totals.tax)},${BigInt(totals.total)},${d.policy.serviceBps},${d.policy.taxBps},${d.policy.taxBase}) RETURNING id`;
 await tx.orderLine.createMany({data:lines.map(l=>({tenant_id:t,order_id:o.id,...l.snapshot}))});
 await tx.auditEvent.create({data:{tenant_id:t,actor_id:actor,order_id:o.id,action:"ORDER_CREATED",details:{source}}});
 return {id:o.id};
}
export class OrderRateLimited extends Error {
 constructor(readonly retryAfter:number){super("Terlalu banyak permintaan. Coba lagi sebentar.");}
}
async function rateLimit(scope:"ip"|"table",identity:string){
 const key=digest("order-public:"+scope+":"+identity);
 const [row]=await db("control").$queryRaw<{hits:number;retry_after:number}[]>`INSERT INTO rate_windows(key,expires_at,hits) VALUES(${key},clock_timestamp()+interval '1 minute',1)
 ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN rate_windows.expires_at<=clock_timestamp() THEN 1 ELSE least(rate_windows.hits+1,1000000) END,expires_at=CASE WHEN rate_windows.expires_at<=clock_timestamp() THEN excluded.expires_at ELSE rate_windows.expires_at END
 RETURNING hits, greatest(1,ceil(extract(epoch FROM expires_at-clock_timestamp())))::int AS retry_after`;
 if(!row)throw Error("Batas pesanan tidak tersedia.");
 if(row.hits>20)throw new OrderRateLimited(row.retry_after);
 await db("control").$queryRaw`SELECT prune_order_security_state()`;
}
export async function createPublicOrder(slug:string,token:string,raw:unknown,ip:string){
 const input=orderInput.parse(raw);
 if(!validSlug(slug)||!tokenPattern.test(token))throw missing();
 if(ip!=="untrusted")await rateLimit("ip",ip);
 const [scope]=await db("tenant").$queryRaw<TableScope[]>`SELECT * FROM resolve_table(${slug},${digest(token)})`;
 if(!scope)throw missing();
 await rateLimit("table",scope.table_id);
 return publicTask(slug,token,true,(tx,s)=>create(tx,s.tenant_id,s.table_id,"QR",input));
}
export function createCashierOrder(token:string|undefined,tableId:string|null,raw:unknown){
 const input=orderInput.parse(raw);
 if(tableId!==null)z.uuid().parse(tableId);
 return tenantTask(token,{write:true},(tx,a)=>create(tx,a.tenant_id,tableId,"CASHIER",input,a.account_id));
}
export function editOrder(token:string|undefined,orderId:string,version:number,raw:unknown){
 const input=orderInput.parse(raw);
 z.uuid().parse(orderId);
 return tenantTask(token,{write:true},async(tx,a)=>{
  const t=a.tenant_id;
  const [o]=await tx.$queryRaw<{version:number;status:string;payment_started_at:Date|null;lock_owner:string|null;lock_token_hash:string|null;lock_expires_at:Date|null;expires_at:Date;service_bps:number;tax_bps:number;tax_base:string}[]>`SELECT version,status::text,payment_started_at,lock_owner,lock_token_hash,lock_expires_at,expires_at,service_bps,tax_bps,tax_base FROM orders WHERE tenant_id=${t}::uuid AND id=${orderId}::uuid FOR UPDATE`;
  if(!o)throw new AccessDenied();
  const fingerprint=digest(JSON.stringify({version,lines:input.lines,guestName:input.guestName,expectedTotal:input.expectedTotal}));
  const [prior]=await tx.$queryRaw<{fingerprint:string}[]>`SELECT details->>'fingerprint' AS fingerprint FROM audit_events
   WHERE tenant_id=${t}::uuid AND order_id=${orderId}::uuid AND actor_id=${a.account_id}::uuid
   AND action='ORDER_EDITED' AND details->>'requestKey'=${input.requestKey} LIMIT 1`;
  if(prior){
   if(prior.fingerprint!==fingerprint)throw Error("Permintaan duplikat berbeda.");
   return;
  }
  if(o.status!=="PENDING"||o.payment_started_at||o.version!==version||o.expires_at<=new Date()||(o.lock_owner&&(o.lock_owner!==a.account_id||o.lock_token_hash!==digest("order-checkout:"+token+":"+orderId))&&o.lock_expires_at&&o.lock_expires_at>new Date()))throw new AccessDenied();
  const existing=await tx.orderLine.findMany({where:{tenant_id:t,order_id:orderId}});
  const lines=await pricedLines(tx,t,input);
  // Preserve issued price for an unchanged menu/variant/addition selection; new selections use current catalog.
  const snapshots=existing.map(l=>({lineId:l.id,menuId:l.menu_id,variantId:l.variant_id,additionIds:l.option_ids,unitPrice:Number(l.unit_price),row:l}));
  for(const [index,line] of lines.entries()){
   const old=findSnapshot(input.lines[index],snapshots)?.row;
   if(old){line.unitPrice=Number(old.unit_price);line.additions=[];line.snapshot={...line.snapshot,menu_name:old.menu_name,variant_name:old.variant_name,additions:old.additions as typeof line.snapshot.additions,unit_price:old.unit_price,line_total:old.unit_price*BigInt(line.quantity)};}
  }
  const totals=calculateTotals(lines,{serviceBps:o.service_bps,taxBps:o.tax_bps,taxBase:o.tax_base==="SUBTOTAL_WITH_SERVICE"?"SUBTOTAL_WITH_SERVICE":"SUBTOTAL"});
  if(totals.total!==input.expectedTotal)throw Error("Konfirmasi ulang harga.");
  await tx.orderLine.deleteMany({where:{tenant_id:t,order_id:orderId}});
  await tx.orderLine.createMany({data:lines.map(l=>({tenant_id:t,order_id:orderId,...l.snapshot}))});
  await tx.order.updateMany({where:{tenant_id:t,id:orderId},data:{guest_name:input.guestName||null,subtotal:BigInt(totals.subtotal),service_fee:BigInt(totals.serviceFee),tax:BigInt(totals.tax),total:BigInt(totals.total),version:{increment:1}}});
  await tx.auditEvent.create({data:{tenant_id:t,actor_id:a.account_id,order_id:orderId,action:"ORDER_EDITED",details:{requestKey:input.requestKey,fingerprint,previousVersion:version,previousLines:existing.map(l=>({menuId:l.menu_id,variantId:l.variant_id,optionIds:l.option_ids,name:l.menu_name,quantity:l.quantity,price:l.unit_price.toString(),note:l.note})),nextTotal:totals.total} as Prisma.InputJsonValue}});
 });
}
export async function publicReceipt(token:string){
 if(!tokenPattern.test(token))throw missing();
 return db("tenant").$transaction(async tx=>{
  const [scope]=await tx.$queryRaw<{tenant_id:string;order_id:string}[]>`SELECT * FROM resolve_receipt(${digest(token)})`;
  if(!scope)throw missing();
  await tx.$queryRaw`SELECT set_config('mumix.tenant_id',${scope.tenant_id},true)`;
  const order=await tx.order.findFirstOrThrow({where:{tenant_id:scope.tenant_id,id:scope.order_id},select:{number:true,table_name:true,guest_name:true,status:true,expires_at:true,payment_started_at:true,created_at:true,paid_at:true,subtotal:true,service_fee:true,tax:true,total:true,method_name:true,tendered:true,change_amount:true,lines:{select:{menu_name:true,variant_name:true,additions:true,quantity:true,unit_price:true,line_total:true,note:true}},outlet:{select:{name:true,subscription_end:true,enabled:true}}}});
  const expired=order.status==="PENDING"&&!order.payment_started_at&&(order.expires_at<=new Date()||order.outlet.subscription_end<=new Date()||!order.outlet.enabled);
  return {...order,status:expired?"EXPIRED":order.status};
 });
}

export function publicMenuPhotoKey(slug:string,token:string,id:string){
 return publicTask(slug,token,false,async(tx,s)=>{
  const item=await tx.menuItem.findFirst({where:{tenant_id:s.tenant_id,id,active:true,archived_at:null,category:{archived_at:null}},select:{photo_key:true}});
  return item?.photo_key;
 });
}
