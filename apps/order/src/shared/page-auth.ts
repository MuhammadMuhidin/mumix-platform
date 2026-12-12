import {cookies,headers} from "next/headers";
import {isIP} from "node:net";
import {redirect} from "next/navigation";
import {sessionCookies,type SessionArea} from "@/modules/auth/secrets";
import {identity,type Identity} from "@/modules/auth/guards";
import {config} from "./config";
export async function sessionToken(area:SessionArea){return (await cookies()).get(sessionCookies[area])?.value;}
export function destination(actor:Identity){return actor.must_change_password?(actor.role==="ADMIN"?"/change-password?area=admin":"/change-password"):actor.role==="ADMIN"?"/admin":"/dashboard";}
export async function requirePage(role?:"ADMIN"|"OWNER"|"CASHIER"){
 const area=role==="ADMIN"?"admin":"customer";
 const actor=await identity(await sessionToken(area));
 if(!actor||(actor.role==="ADMIN")!==(area==="admin"))redirect(area==="admin"?"/login?area=admin":"/login?area=customer");
 if(actor.must_change_password)redirect(destination(actor));
 if(role&&actor.role!==role)redirect(destination(actor));
 return actor;
}
export async function checkOrigin(input?:Headers){
 const origin=(input??await headers()).get("origin");
 if(origin!==config().APP_ORIGIN)throw new Error("Origin tidak valid.");
}
export async function requestIp(input?:Headers){
 if(config().TRUST_PROXY_IP!=="yes")return "untrusted";
 const ip=(input??await headers()).get("x-real-ip");
 return ip&&isIP(ip)?ip:"untrusted";
}
