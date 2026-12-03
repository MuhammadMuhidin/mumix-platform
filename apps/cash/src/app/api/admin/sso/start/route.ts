import {NextResponse} from "next/server";
import {begin,flowCookie,flowOptions} from "@/modules/auth/admin-sso.mjs";
export const dynamic="force-dynamic";
export async function GET(){
 try{const {url,transaction}=await begin();const res=NextResponse.redirect(url,303);res.headers.set("Cache-Control","no-store");res.headers.set("Referrer-Policy","no-referrer");res.cookies.set(flowCookie,transaction,flowOptions);return res;}catch{return NextResponse.json({error:"SSO admin belum tersedia"},{status:503,headers:{"Cache-Control":"no-store"}});}
}
