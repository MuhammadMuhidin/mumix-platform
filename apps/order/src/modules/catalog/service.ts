import {z} from "zod";
import {tenantTask} from "@/modules/auth/guards";
import {digest,opaque,hashPassword} from "@/modules/auth/secrets";
import {usernameSchema,passwordSchema} from "@/modules/auth/service";
import type {Tx} from "@/shared/db";
import {cleanupPhotos} from "./photo";
const id=z.uuid();
const name=z.string().trim().min(1).max(160);
const money=z.string().trim().regex(/^\d{1,13}$/).pipe(z.coerce.number<string>().int().min(0).max(1_000_000_000_000));
const input=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("category"),id:id.optional(),name,archive:z.boolean().default(false)}),
 z.object({kind:z.literal("menu"),id:id.optional(),categoryId:id,name,description:z.string().max(2000),price:money,active:z.boolean(),archive:z.boolean().default(false)}),
 z.object({kind:z.literal("option"),id:id.optional(),menuId:id,name,price:money,optionKind:z.enum(["VARIANT","ADDITION"]),active:z.boolean(),archive:z.boolean().default(false)}),
 z.object({kind:z.literal("table"),id:id.optional(),name,active:z.boolean(),rotate:z.boolean().default(false),archive:z.boolean().default(false)}),
 z.object({kind:z.literal("method"),id:id.optional(),name,paymentKind:z.enum(["CASH","NON_CASH"]),active:z.boolean(),archive:z.boolean().default(false)}),
 z.object({kind:z.literal("cashier"),id:id.optional(),username:usernameSchema.optional(),password:passwordSchema.optional(),active:z.boolean()}),
 z.object({kind:z.literal("availability"),id,entity:z.enum(["menu","option"]),available:z.boolean()}),
 z.object({kind:z.literal("pause"),paused:z.boolean()}),
 z.object({kind:z.literal("settings"),name,address:z.string().max(500),contact:z.string().max(100),timezone:z.enum(["Asia/Jakarta","Asia/Makassar","Asia/Jayapura"]),expiry:z.coerce.number().int().min(1).max(1440),serviceBps:z.coerce.number().int().min(0).max(10000),taxBps:z.coerce.number().int().min(0).max(10000),taxBase:z.enum(["SUBTOTAL","SUBTOTAL_WITH_SERVICE"]),paperWidth:z.coerce.number().refine(n=>n===58||n===80)}),
 z.object({kind:z.literal("hours"),weekday:z.coerce.number().int().min(0).max(6),open:z.coerce.number().int().min(0).max(1439),close:z.coerce.number().int().min(0).max(1440),allDay:z.boolean(),closed:z.boolean()}),
]);
async function changed(tx:Tx,count:number,tenant:string,actor:string,action:string){
 if(count!==1)throw Error("Data tidak ditemukan.");
 await tx.auditEvent.create({data:{tenant_id:tenant,actor_id:actor,action}});
}
export async function manage(token:string|undefined,raw:unknown){
 const v=input.parse(raw);
 let removedPhoto:string|null=null;
 await tenantTask(token,{write:true,owner:v.kind!=="availability"&&v.kind!=="pause"},async(tx,a)=>{
  const t=a.tenant_id,actor=a.account_id;
  let count=1;
  if("archive" in v&&v.archive){
   if(!v.id)throw Error("Data tidak ditemukan.");
   const [result]=await tx.$queryRaw<{photo_key:string|null}[]>`SELECT * FROM remove_catalog_entry(${digest(token!)},${v.kind},${v.id}::uuid)`;
   removedPhoto=result?.photo_key??null;
   return;
  }
  switch(v.kind){
   case "category": {
    if(v.id){const result=await tx.category.updateMany({where:{id:v.id,tenant_id:t,archived_at:null},data:{name:v.name}});count=result.count;}
    else await tx.category.create({data:{tenant_id:t,name:v.name}});
    break;
   }
   case "menu":{
    if(!await tx.category.findFirst({where:{id:v.categoryId,tenant_id:t,archived_at:null}}))throw Error("Kategori tidak tersedia.");
    const data={name:v.name,category_id:v.categoryId,description:v.description,price:BigInt(v.price),active:v.active};
    if(v.id)count=(await tx.menuItem.updateMany({where:{id:v.id,tenant_id:t,archived_at:null},data})).count;
    else {if(await tx.menuItem.count({where:{tenant_id:t,archived_at:null}})>=500)throw Error("Batas teknis 500 menu tercapai.");await tx.menuItem.create({data:{tenant_id:t,...data}});}
    break;
   }
   case "option":{
    if(!await tx.menuItem.findFirst({where:{id:v.menuId,tenant_id:t,archived_at:null}}))throw Error("Menu tidak tersedia.");
    const data={name:v.name,price:BigInt(v.price),kind:v.optionKind,active:v.active};
    if(v.id)count=(await tx.menuOption.updateMany({where:{id:v.id,tenant_id:t,menu_id:v.menuId,archived_at:null},data})).count;
    else await tx.menuOption.create({data:{tenant_id:t,menu_id:v.menuId,...data}});
    break;
   }
   case "table":{
    const code=opaque(),data={name:v.name,active:v.active};
    if(v.id){
     count=await tx.$executeRaw`UPDATE dining_tables SET name=${data.name},active=${data.active},qr_token=CASE WHEN ${v.rotate} OR qr_token IS NULL THEN ${code} ELSE qr_token END,qr_token_hash=CASE WHEN ${v.rotate} OR qr_token IS NULL THEN ${digest(code)} ELSE qr_token_hash END WHERE tenant_id=${t}::uuid AND id=${v.id}::uuid AND archived_at IS NULL`;
    }else await tx.$executeRaw`INSERT INTO dining_tables(tenant_id,name,active,qr_token,qr_token_hash) VALUES(${t}::uuid,${v.name},${v.active},${code},${digest(code)})`;
    break;
   }
   case "method":{
    const data={name:v.name,kind:v.paymentKind,active:v.active};
    if(v.id){
     if(await tx.order.findFirst({where:{tenant_id:t,status:"PENDING",payment_started_at:{not:null}}}))throw Error("Selesaikan pembayaran sebelum mengubah metode.");
     count=(await tx.paymentMethod.updateMany({where:{id:v.id,tenant_id:t,archived_at:null},data})).count;
    }else await tx.paymentMethod.create({data:{tenant_id:t,...data}});
    break;
   }
   case "cashier":{
    if(!token||(!v.id&&(!v.username||!v.password))||(v.username&&v.username===v.password))throw Error("Kredensial tidak valid.");
    if(v.id&&v.password){const [existing]=await tx.$queryRaw<{username:string}[]>`SELECT username FROM accounts WHERE tenant_id=${t}::uuid AND id=${v.id}::uuid AND role='CASHIER'`;if(!existing||existing.username===v.password)throw Error("Kredensial tidak valid.");}
    const hash=v.password?await hashPassword(v.password):null;
    await tx.$queryRaw`SELECT manage_cashier(${digest(token)},${v.id??null}::uuid,${v.username??null},${hash},${v.active})`;
    return;
   }
   case "availability":
    count=v.entity==="menu"?(await tx.menuItem.updateMany({where:{id:v.id,tenant_id:t,archived_at:null},data:{available:v.available}})).count:(await tx.menuOption.updateMany({where:{id:v.id,tenant_id:t,archived_at:null},data:{available:v.available}})).count;
    break;
   case "pause":
    count=(await tx.outletSettings.updateMany({where:{tenant_id:t},data:{paused:v.paused}})).count;
    break;
   case "settings":
    await tx.$executeRaw`SELECT update_outlet_profile(${digest(token!)},${v.name},${v.address},${v.contact},${v.timezone})`;
    count=(await tx.outletSettings.updateMany({where:{tenant_id:t},data:{expiry_minutes:v.expiry,service_bps:v.serviceBps,tax_bps:v.taxBps,tax_base:v.taxBase,paper_width:v.paperWidth}})).count;
    break;
   case "hours":
    if(!v.closed&&!v.allDay&&v.open===v.close)throw Error("Jam buka dan tutup tidak boleh sama.");
    await tx.openingHours.deleteMany({where:{tenant_id:t,weekday:v.weekday}});
    if(!v.closed)await tx.openingHours.create({data:{tenant_id:t,weekday:v.weekday,open_minute:v.open,close_minute:v.close,all_day:v.allDay}});
    break;
  }
  await changed(tx,count,t,actor,"CATALOG_"+v.kind.toUpperCase());
 });
 if(removedPhoto)await cleanupPhotos(token);
}
export function management(token:string|undefined,panel?:string){
 return tenantTask(token,{},async(tx,a)=>{
  const t=a.tenant_id;
  const [outlet]=await tx.$queryRaw<{id:string;slug:string;name:string;address:string;contact:string;timezone:string}[]>`SELECT id,slug,name,address,contact,timezone FROM outlets WHERE id=${t}::uuid`;
  const settings=await tx.outletSettings.findUniqueOrThrow({where:{tenant_id:t}});
  const categories=!panel||panel==="menu"||panel==="kategori"?await tx.category.findMany({where:{tenant_id:t,archived_at:null},orderBy:{name:"asc"}}):[];
  const menus=!panel||panel==="menu"?await tx.menuItem.findMany({where:{tenant_id:t,archived_at:null},include:{options:{where:{archived_at:null},orderBy:{name:"asc"}}},orderBy:{name:"asc"}}):[];
  if(a.role!=="OWNER")return {outlet,settings,categories,menus,tables:[],methods:[],cashiers:[],hours:[]};
  const [tables,methods,cashiers,hours]=await Promise.all([
   !panel||panel==="meja"?tx.$queryRaw<{id:string;name:string;active:boolean;qr_token:string|null}[]>`SELECT id,name,active,qr_token FROM dining_tables WHERE tenant_id=${t}::uuid AND archived_at IS NULL ORDER BY name`:Promise.resolve([]),
   !panel||panel==="metode"?tx.paymentMethod.findMany({where:{tenant_id:t,archived_at:null},orderBy:{name:"asc"}}):Promise.resolve([]),
   !panel||panel==="kasir"?tx.$queryRaw<{id:string;username:string;active:boolean}[]>`SELECT id,username,active FROM accounts WHERE tenant_id=${t}::uuid AND role='CASHIER' ORDER BY username`:Promise.resolve([]),
   !panel||panel==="jadwal"?tx.openingHours.findMany({where:{tenant_id:t},orderBy:{weekday:"asc"}}):Promise.resolve([]),
  ]);
  return {outlet,settings,categories,menus,tables,methods,cashiers,hours};
 });
}
