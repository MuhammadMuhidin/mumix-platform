"use server";
import {ZodError} from "zod";
import {randomUUID} from "node:crypto";
import {redirect} from "next/navigation";
import {checkOrigin,sessionToken} from "@/shared/page-auth";
import {createPlan,updatePlan,createCustomer,activateSubscription,renew,manageCustomer,changeCustomerEmail,sendCustomerRecovery,setSignupEnabled} from "@/modules/customer-admin/service";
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
export async function createPlanAction(form:FormData){return submit("paket",async()=>createPlan(await sessionToken("admin"),{...fields(form,["name","description","durationDays","price","regularPrice"]),featured:form.get("featured")==="on"}));}
export async function updatePlanAction(form:FormData){return submit("paket",async()=>updatePlan(await sessionToken("admin"),{...fields(form,["id","name","description","durationDays","price","regularPrice"]),featured:form.get("featured")==="on",active:form.get("active")==="on"}));}
export async function renewAction(form:FormData){return submit("pelanggan",async()=>{if(form.get("paid")!=="on")throw Error();await renew(await sessionToken("admin"),fields(form,["tenantId","planId","requestKey","expectedEnd"]));});}
export async function signupSettingAction(form:FormData){return submit("ringkasan",async()=>{
 const value=form.get("enabled");
 if(value!=="true"&&value!=="false")throw Error();
 await setSignupEnabled(await sessionToken("admin"),value==="true");
});}
export async function activateSubscriptionAction(form:FormData){return submit("pelanggan",async()=>{if(form.get("paid")!=="on")throw Error();await activateSubscription(await sessionToken("admin"),fields(form,["tenantId","planId","requestKey","expectedEnd"]));});}

type CustomerResult={ok:boolean;message:string;email?:string};
export async function activateWithResult(_previous:CustomerResult,form:FormData):Promise<CustomerResult>{
 try{
  await checkOrigin();
  if(form.has("password"))throw Error();
  const {email}=await createCustomer(await sessionToken("admin"),fields(form,["name","slug","username"]));
  return {ok:true,message:"Akun dibuat. Langganan menunggu aktivasi.",email};
 }catch(e){return {ok:false,message:errorCode(e)==="duplicate"?"Slug atau email sudah digunakan.":errorCode(e)==="validation"?"Isian tidak valid. Periksa slug dan email.":"Pembuatan akun gagal. Periksa data pelanggan."};}
}

export async function manageCustomerWithResult(form:FormData):Promise<CustomerResult>{
 try{
  await checkOrigin();
  if(form.has("password")||form.get("confirmed")!=="on")throw Error();
  const token=await sessionToken("admin"),action=form.get("action");
  if(action==="change_email"||action==="migrate"||action==="resend_email"||action==="cancel_email"){
   const operation=action==="resend_email"?"resend":action==="cancel_email"?"cancel":"request";
   await changeCustomerEmail(token,{...fields(form,operation==="request"?["tenantId","username","email"]:["tenantId","username"]),action:operation});
   return {ok:true,message:operation==="cancel"?"Perubahan email dibatalkan.":"Konfirmasi perubahan email masuk antrean."};
  }
  if(action==="status"){
   await manageCustomer(token,{tenantId:form.get("tenantId"),enabled:form.get("enabled")==="on"});
   return {ok:true,message:"Status akun tersimpan."};
  }
  const queued=await sendCustomerRecovery(token,fields(form,["tenantId","email","action"]));
  return queued?{ok:true,message:"Email dijadwalkan. Status pengiriman: Menunggu."}:
   {ok:false,message:"Mohon tunggu sebelum mengirim ulang email."};
 }catch(e){
  return {ok:false,message:errorCode(e)==="duplicate"?"Email sudah digunakan.":errorCode(e)==="validation"?"Periksa email dan data pelanggan.":"Perubahan akun gagal. Muat ulang dan periksa data terbaru."};
 }
}
