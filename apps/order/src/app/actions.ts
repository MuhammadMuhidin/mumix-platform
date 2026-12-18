"use server";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {login,logout,changePassword} from "@/modules/auth/service";
import {cookieOptions,sessionCookies,SESSION_SECONDS,type SessionArea} from "@/modules/auth/secrets";
import {sessionToken,destination,checkOrigin,requestIp} from "@/shared/page-auth";
function field(form:FormData,key:string){const value=form.get(key);return typeof value==="string"?value:"";}
export async function loginAction(form:FormData){
 let next:string;
 try{
  await checkOrigin();
  const result=await login({username:field(form,"username"),password:field(form,"password"),oldByArea:{admin:await sessionToken("admin"),customer:await sessionToken("customer")},ip:await requestIp()});
  const area:SessionArea=result.actor.role==="ADMIN"?"admin":"customer";
  (await cookies()).set(sessionCookies[area],result.token,{...cookieOptions,maxAge:SESSION_SECONDS});
  next=destination(result.actor);
 }catch{next="/login?error=1";}
 redirect(next);
}
export async function logoutAction(area:SessionArea){
 await checkOrigin();
 await logout(await sessionToken(area),area);
 (await cookies()).set(sessionCookies[area],"",{...cookieOptions,maxAge:0});
 redirect(area==="admin"?"/login?area=admin":"/login");
}
export async function passwordAction(area:SessionArea,form:FormData){
 let next=area==="admin"?"/admin":"/dashboard";
 try{
  await checkOrigin();
  const password=field(form,"password");
  if(password!==field(form,"confirmation"))throw Error();
  const token=await changePassword(await sessionToken(area),field(form,"current"),password,area);
  (await cookies()).set(sessionCookies[area],token??"",{...cookieOptions,maxAge:token?SESSION_SECONDS:0});
  if(!token)next="/login?password=changed";
 }catch{next=area==="admin"?"/change-password?area=admin&error=1":"/change-password?error=1";}
 redirect(next);
}
