"use server";
import {redirect} from "next/navigation";
import {checkOrigin,sessionToken} from "@/shared/page-auth";
import {manage} from "@/modules/catalog/service";
export async function manageAction(form:FormData){
 let result="success";
 try{
  await checkOrigin();
  const raw:Record<string,unknown>=Object.fromEntries(form);
  for(const key of ["active","archive","rotate","available","paused","allDay","closed"])raw[key]=form.get(key)==="on";
  for(const key of ["id","username","password"])if(!raw[key])delete raw[key];
  await manage(await sessionToken(),raw);
 }catch{result="error";}
 redirect("/dashboard/manage?"+result+"=1");
}
