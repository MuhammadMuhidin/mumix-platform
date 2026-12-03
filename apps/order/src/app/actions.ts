"use server";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {login,logout,changePassword} from "@/modules/auth/service";
import {cookieOptions,SESSION} from "@/modules/auth/secrets";
import {sessionToken,destination,checkOrigin,requestIp} from "@/shared/page-auth";
import {identity} from "@/modules/auth/guards";
import {endSessionUrl} from "@/modules/auth/admin-sso.mjs";
function field(form:FormData,key:string){const value=form.get(key);return typeof value==="string"?value:"";}
export async function loginAction(form:FormData){
 let next:string;
 try{
  await checkOrigin();
  const result=await login({username:field(form,"username"),password:field(form,"password"),old:await sessionToken(),ip:await requestIp()});
  (await cookies()).set(SESSION,result.token,{...cookieOptions,maxAge:43200});
  next=destination(result.actor);
 }catch{next="/login?error=1";}
 redirect(next);
}
export async function logoutAction(){
 await checkOrigin();
 const token=await sessionToken();
 const actor=await identity(token);
 await logout(token);
 (await cookies()).set(SESSION,"",{...cookieOptions,maxAge:0});
 redirect(actor?.sso?endSessionUrl():"/login");
}
export async function passwordAction(form:FormData){
 let next="/dashboard";
 try{
  await checkOrigin();
  const password=field(form,"password");
  if(password!==field(form,"confirmation"))throw Error();
  const token=await changePassword(await sessionToken(),field(form,"current"),password);
  (await cookies()).set(SESSION,token,{...cookieOptions,maxAge:43200});
 }catch{next="/change-password?error=1";}
 redirect(next);
}
