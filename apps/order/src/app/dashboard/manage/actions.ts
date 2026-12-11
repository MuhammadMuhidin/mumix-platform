"use server";
import {randomUUID} from "node:crypto";
import {redirect} from "next/navigation";
import {checkOrigin,sessionToken} from "@/shared/page-auth";
import {manage} from "@/modules/catalog/service";
import {percentageToBps} from "@/modules/tenant/fee-percentage";
export async function manageAction(form:FormData){
 let result="success";
 try{
  await checkOrigin();
  const raw:Record<string,unknown>=Object.fromEntries(form);
  for(const key of ["active","archive","rotate","available","paused","allDay","closed"])raw[key]=form.get(key)==="on";
  for(const key of ["id","username","password"])if(!raw[key])delete raw[key];
  if(raw.kind==="cashier")throw Error("Gunakan formulir akun kasir.");
  if(raw.kind==="settings"){
   raw.serviceBps=percentageToBps(form.get("servicePercent"));
   raw.taxBps=percentageToBps(form.get("taxPercent"));
  }
  await manage(await sessionToken("customer"),raw);
 }catch{result="error";}
 const kind=String(form.get("kind")??"");
 const panels:Record<string,string>={pause:"penerimaan",category:"kategori",menu:"menu",option:"menu",availability:"menu",table:"meja",method:"metode",cashier:"kasir",settings:"identitas",hours:"jadwal"};
 const edit=String(form.get("returnMenu")??"");
 const keep=kind!=="menu"||result==="error"||form.get("archive")!=="on";
 redirect("/dashboard/manage?bagian="+(Object.hasOwn(panels,kind)?panels[kind]:"penerimaan")+(keep&&/^[a-f0-9-]{36}$/i.test(edit)?"&edit="+edit:"")+"&"+result+"=1&notice="+randomUUID());
}

export async function quickOperationalAction(raw:{kind:"pause"|"availability";id?:string;entity?:"menu"|"option";value:boolean}){
 try{
  await checkOrigin();
  if(typeof raw.value!=="boolean")return {ok:false};
  if(raw.kind==="pause")await manage(await sessionToken("customer"),{kind:"pause",paused:raw.value});
  else if(raw.kind==="availability")await manage(await sessionToken("customer"),{kind:"availability",id:raw.id,entity:raw.entity,available:raw.value});
  else return {ok:false};
  return {ok:true};
 }catch{return {ok:false};}
}

export async function manageCashierWithResult(_previous:{ok:boolean;message:string;credential?:string|null},form:FormData):Promise<{ok:boolean;message:string;credential?:string|null}>{
 try{
  await checkOrigin();if(form.has("password"))throw Error();
  const {credential}=await manage(await sessionToken("customer"),{kind:"cashier",id:form.get("id")||undefined,username:form.get("username")||undefined,reset:form.get("reset")==="on",active:form.get("active")==="on"});
  return {ok:true,message:"Perubahan tersimpan.",credential};
 }catch{return {ok:false,message:"Perubahan akun kasir gagal."};}
}
