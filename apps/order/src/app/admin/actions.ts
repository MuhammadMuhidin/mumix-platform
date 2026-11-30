"use server";
import {redirect} from "next/navigation";
import {checkOrigin,sessionToken} from "@/shared/page-auth";
import {createPlan,updatePlan,createCustomer,renew,manageCustomer} from "@/modules/customer-admin/service";
function fields(form:FormData,keys:string[]){return Object.fromEntries(keys.map(k=>[k,form.get(k)]));}
async function submit(work:()=>Promise<unknown>){
 let path="/admin?success=1";
 try{await checkOrigin();await work();}catch{path="/admin?error=1";}
 redirect(path);
}
export async function createPlanAction(form:FormData){return submit(async()=>createPlan(await sessionToken(),{...fields(form,["name","description","durationDays","price","regularPrice"]),featured:form.get("featured")==="on"}));}
export async function updatePlanAction(form:FormData){return submit(async()=>updatePlan(await sessionToken(),{...fields(form,["id","name","description","durationDays","price","regularPrice"]),featured:form.get("featured")==="on",active:form.get("active")==="on"}));}
export async function createCustomerAction(form:FormData){return submit(async()=>{if(form.get("paid")!=="on")throw Error();await createCustomer(await sessionToken(),fields(form,["name","slug","username","password","planId"]));});}
export async function renewAction(form:FormData){return submit(async()=>{if(form.get("paid")!=="on")throw Error();await renew(await sessionToken(),fields(form,["tenantId","planId","requestKey"]));});}

export async function manageCustomerAction(form:FormData){return submit(async()=>manageCustomer(await sessionToken(),{tenantId:form.get("tenantId"),enabled:form.get("enabled")==="on",password:form.get("password")||undefined}));}
