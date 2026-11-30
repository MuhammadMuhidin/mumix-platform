"use server";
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
  if(raw.kind==="settings"){
   raw.serviceBps=percentageToBps(form.get("servicePercent"));
   raw.taxBps=percentageToBps(form.get("taxPercent"));
  }
  await manage(await sessionToken(),raw);
 }catch{result="error";}
 const kind=String(form.get("kind")??"");
 const panels:Record<string,string>={pause:"penerimaan",category:"kategori",menu:"menu",option:"menu",availability:"menu",table:"meja",method:"metode",cashier:"kasir",settings:"identitas",hours:"jadwal"};
 redirect("/dashboard/manage?bagian="+(Object.hasOwn(panels,kind)?panels[kind]:"penerimaan")+"&"+result+"=1");
}
