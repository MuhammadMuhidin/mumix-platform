"use server";
import {ZodError} from "zod";
import {randomUUID} from "node:crypto";
import {redirect} from "next/navigation";
import {checkOrigin,sessionToken} from "@/shared/page-auth";
import {createPlan,updatePlan,createCustomer,renew,manageCustomer} from "@/modules/customer-admin/service";
function fields(form:FormData,keys:string[]){return Object.fromEntries(keys.map(k=>[k,form.get(k)]));}
function errorCode(error:unknown){
 if(error instanceof ZodError)return "validation";
 if(error&&typeof error==="object"&&"code" in error){
  if(error.code==="P2002")return "duplicate";
  if(error.code==="P2025")return "missing";
 }
 return "1";
}
async function submit(panel:string,work:()=>Promise<unknown>){
 const notice=randomUUID();
 let path="/admin?bagian="+panel+"&success=1&notice="+notice;
 try{await checkOrigin();await work();}catch(e){path="/admin?bagian="+panel+"&error="+errorCode(e)+"&notice="+notice;}
 redirect(path);
}
export async function createPlanAction(form:FormData){return submit("paket",async()=>createPlan(await sessionToken(),{...fields(form,["name","description","durationDays","price","regularPrice"]),featured:form.get("featured")==="on"}));}
export async function updatePlanAction(form:FormData){return submit("paket",async()=>updatePlan(await sessionToken(),{...fields(form,["id","name","description","durationDays","price","regularPrice"]),featured:form.get("featured")==="on",active:form.get("active")==="on"}));}
export async function createCustomerAction(form:FormData){return submit("aktivasi",async()=>{if(form.get("paid")!=="on")throw Error();await createCustomer(await sessionToken(),fields(form,["name","slug","username","password","planId"]));});}
export async function renewAction(form:FormData){return submit("pelanggan",async()=>{if(form.get("paid")!=="on")throw Error();await renew(await sessionToken(),fields(form,["tenantId","planId","requestKey"]));});}

export async function manageCustomerAction(form:FormData){return submit("pelanggan",async()=>manageCustomer(await sessionToken(),{tenantId:form.get("tenantId"),enabled:form.get("enabled")==="on",password:form.get("password")||undefined}));}

export async function activateWithResult(_previous:{ok:boolean;message:string},form:FormData){
 try{
  await checkOrigin();
  if(form.get("paid")!=="on")return {ok:false,message:"Konfirmasi pembayaran terlebih dahulu."};
  await createCustomer(await sessionToken(),fields(form,["name","slug","username","password","planId"]));
  return {ok:true,message:"Perubahan tersimpan."};
 }catch(e){return {ok:false,message:errorCode(e)==="duplicate"?"Slug atau username sudah digunakan.":errorCode(e)==="validation"?"Isian tidak valid. Periksa slug, username dan kata sandi.":"Aktivasi gagal. Periksa data dan paket aktif."};}
}
