import {NextResponse,type NextRequest} from "next/server";
import {begin,flowCookie,flowOptions} from "@/modules/auth/admin-sso.mjs";
import {AuthRateLimit,limitSso} from "@/modules/auth/service";
import {requestIp} from "@/shared/page-auth";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 try{
  await limitSso(await requestIp());
  const {url,transaction}=await begin(req.nextUrl.searchParams.get("fresh")==="1");
  const res=NextResponse.redirect(url,303);
  res.headers.set("Cache-Control","no-store");
  res.headers.set("Referrer-Policy","no-referrer");
  res.cookies.set(flowCookie,transaction,flowOptions);
  return res;
 }catch(error){
  const limited=error instanceof AuthRateLimit;
  return NextResponse.json({error:limited?"Terlalu banyak permintaan":"SSO admin belum tersedia"},{status:limited?429:503,headers:{"Cache-Control":"no-store"}});
 }
}
