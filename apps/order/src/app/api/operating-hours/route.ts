import {z} from "zod";
import {AccessDenied,tenantTask} from "@/modules/auth/guards";
import {checkOrigin,sessionToken} from "@/shared/page-auth";
import {fromHours,sameSchedule,validSchedule,closedSchedule} from "@/modules/tenant/schedule-draft";

const day=z.object({mode:z.enum(["closed","full","custom"]),open:z.number().int().min(0).max(1439),close:z.number().int().min(0).max(1440)}).strict().refine(validSchedule);
const input=z.object({weekday:z.number().int().min(0).max(6),expected:day,value:day}).strict();

export async function PATCH(request:Request){
 try{await checkOrigin();}catch{return Response.json({error:"Akses tidak tersedia."},{status:403});}
 const parsed=input.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return Response.json({error:"Jadwal tidak valid."},{status:400});
 const {weekday,expected,value}=parsed.data;
 try{
  const result=await tenantTask(await sessionToken("customer"),{write:true,owner:true},async(tx,a)=>{
   // tenantTask locks the operational outlet before reading or writing.
   const where={tenant_id:a.tenant_id,weekday};
   const rows=await tx.openingHours.findMany({where,take:2});
   if(rows.length>1)return {kind:"unsupported" as const};
   const current=fromHours(rows[0]);
   if(sameSchedule(current,value))return {kind:"saved" as const,value:current};
   if(!sameSchedule(current,expected))return {kind:"conflict" as const,value:current};
   await tx.openingHours.deleteMany({where});
   if(value.mode!=="closed")await tx.openingHours.create({data:{...where,open_minute:value.open,close_minute:value.close,all_day:value.mode==="full"}});
   await tx.auditEvent.create({data:{tenant_id:a.tenant_id,actor_id:a.account_id,action:"CATALOG_HOURS"}});
   return {kind:"saved" as const,value:value.mode==="closed"?closedSchedule:value};
  });
  if(result.kind==="unsupported")return Response.json({error:"Jadwal memiliki beberapa sesi. Hubungi admin."},{status:409});
  return Response.json(result,{status:result.kind==="conflict"?409:200});
 }catch(error){
  if(error instanceof AccessDenied)return Response.json({error:"Akses tidak tersedia."},{status:403});
  return Response.json({error:"Jadwal gagal disimpan."},{status:500});
 }
}
