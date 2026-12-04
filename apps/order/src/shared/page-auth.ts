import {cookies,headers} from "next/headers";
import {redirect} from "next/navigation";
import {ADMIN_SESSION,SESSION} from "@/modules/auth/secrets";
import {identity,type Identity} from "@/modules/auth/guards";
import {config} from "./config";
import {ssoRequired} from "@/modules/auth/admin-sso.mjs";
export function sessionCookie(admin=false){return admin&&ssoRequired()?ADMIN_SESSION:SESSION;}
export async function sessionToken(admin=false){return (await cookies()).get(sessionCookie(admin))?.value;}
export function destination(actor:Identity){return actor.must_change_password?"/change-password":actor.role==="ADMIN"?"/admin":"/dashboard";}
export async function requirePage(role?:"ADMIN"|"OWNER"|"CASHIER"){
 const actor=await identity(await sessionToken(role==="ADMIN"));
 if(!actor)redirect(role==="ADMIN"&&ssoRequired()?"/api/admin/sso/start":"/login");
 if(actor.must_change_password)redirect("/change-password");
 if(role&&actor.role!==role)redirect(destination(actor));
 return actor;
}
export async function checkOrigin(){
 const origin=(await headers()).get("origin");
 if(origin!==config().APP_ORIGIN)throw new Error("Origin tidak valid.");
}
export async function requestIp(){
 if(config().TRUST_PROXY_IP!=="yes")return "untrusted";
 const ip=(await headers()).get("x-real-ip");
 return ip&&/^[0-9a-fA-F:.]{3,64}$/.test(ip)?ip:"untrusted";
}
