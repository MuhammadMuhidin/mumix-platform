import {cookies,headers} from "next/headers";
import {isIP} from "node:net";
import {redirect} from "next/navigation";
import {SESSION} from "@/modules/auth/secrets";
import {identity,type Identity} from "@/modules/auth/guards";
import {config} from "./config";
export async function sessionToken(){return (await cookies()).get(SESSION)?.value;}
export function destination(actor:Identity){return actor.must_change_password?"/change-password":actor.role==="ADMIN"?"/admin":"/dashboard";}
export async function requirePage(role?:"ADMIN"|"OWNER"|"CASHIER"){
 const actor=await identity(await sessionToken());
 if(!actor)redirect("/login");
 if(actor.must_change_password)redirect("/change-password");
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
