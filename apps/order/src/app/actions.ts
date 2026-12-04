"use server";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {login,logout,changePassword,rateLimit} from "@/modules/auth/service";
import {TOTP_CHALLENGE,cancelChallenge,verifyLoginChallenge,configureTotp} from "@/modules/auth/admin-totp";
import {identity} from "@/modules/auth/guards";
import {cookieOptions,SESSION} from "@/modules/auth/secrets";
import {sessionToken,destination,checkOrigin,requestIp} from "@/shared/page-auth";
function field(form:FormData,key:string){const value=form.get(key);return typeof value==="string"?value:"";}
export async function loginAction(form:FormData){
 let next:string;
 try{
  await checkOrigin();
  const result=await login({username:field(form,"username"),password:field(form,"password"),old:await sessionToken(),ip:await requestIp()});
  const jar=await cookies();
  if(result.challenge){
   jar.set(SESSION,"",{...cookieOptions,maxAge:0});
   jar.set(TOTP_CHALLENGE,result.challenge,{...cookieOptions,maxAge:300});
   next="/login?verify=1";
  }else{
   if(!result.token||!result.actor)throw Error();
   await cancelChallenge(jar.get(TOTP_CHALLENGE)?.value);
   jar.set(TOTP_CHALLENGE,"",{...cookieOptions,maxAge:0});
   jar.set(SESSION,result.token,{...cookieOptions,maxAge:43200});
   next=destination(result.actor);
  }
 }catch{next="/login?error=1";}
 redirect(next);
}
export async function logoutAction(){
 await checkOrigin();
 await logout(await sessionToken());
 const jar=await cookies();await cancelChallenge(jar.get(TOTP_CHALLENGE)?.value);jar.set(TOTP_CHALLENGE,"",{...cookieOptions,maxAge:0});
 (await cookies()).set(SESSION,"",{...cookieOptions,maxAge:0});
 redirect("/login");
}
export async function passwordAction(form:FormData){
 let next="/login";
 try{
  await checkOrigin();
  const password=field(form,"password");
  if(password!==field(form,"confirmation"))throw Error();
  const token=await changePassword(await sessionToken(),field(form,"current"),password);
  (await cookies()).set(SESSION,token,{...cookieOptions,maxAge:43200});
 }catch{next="/change-password?error=1";}
 redirect(next);
}

export async function verifyTotpAction(form:FormData){
 let next="/login?verify=1&error=1";
 try{
  await checkOrigin();await rateLimit("totp-ip:"+await requestIp(),50);
  const jar=await cookies(),raw=await verifyLoginChallenge(jar.get(TOTP_CHALLENGE)?.value,field(form,"code"));
  jar.set(TOTP_CHALLENGE,"",{...cookieOptions,maxAge:0});jar.set(SESSION,raw,{...cookieOptions,maxAge:43200});next="/login";
 }catch{/* Keep a generic authentication error; never log the supplied code. */}
 redirect(next);
}
export async function configureTotpAction(form:FormData){
 try{
  await checkOrigin();
  const raw=await sessionToken(),actor=await identity(raw);
  if(!actor||actor.role!=="ADMIN"||actor.must_change_password)throw Error();
  await rateLimit("totp-config:"+actor.account_id,10);
  const action=field(form,"operation");
  const result=await configureTotp(raw,field(form,"password"),action,field(form,"code"),field(form,"enrollmentId"));
  if(action!=="begin"){const jar=await cookies();jar.set(SESSION,"",{...cookieOptions,maxAge:0});jar.set(TOTP_CHALLENGE,"",{...cookieOptions,maxAge:0});}
  return {ok:true as const,result};
 }catch{return {ok:false as const,error:"Verifikasi gagal. Periksa kredensial atau mulai kembali."};}
}
