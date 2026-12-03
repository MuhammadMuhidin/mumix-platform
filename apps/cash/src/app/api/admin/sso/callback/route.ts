import {NextResponse,type NextRequest} from "next/server";
import {finish,flowCookie,flowOptions} from "@/modules/auth/admin-sso.mjs";
import {issueAdminSession} from "@/modules/auth/admin-sso-session";
import {SESSION,cookieOptions} from "@/modules/auth/secrets";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 let res:NextResponse;
 try{const claims=await finish(req.url,req.cookies.get(flowCookie)?.value);const raw=await issueAdminSession(claims);res=NextResponse.redirect(new URL("/admin",process.env.APP_ORIGIN),303);res.cookies.set(SESSION,raw,{...cookieOptions,maxAge:300});}
 catch{res=NextResponse.json({error:"Autentikasi admin tidak tersedia atau ditolak"},{status:403});}
 res.cookies.set(flowCookie,"",{...flowOptions,maxAge:0});res.headers.set("Cache-Control","no-store");res.headers.set("Referrer-Policy","no-referrer");return res;
}
