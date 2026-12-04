import {NextResponse,type NextRequest} from "next/server";
import {begin,flowCookie,flowOptions} from "@/modules/auth/admin-sso.mjs";
import {clientAddress,limit} from "@/shared/rate-limit";
import {Fault} from "@/shared/errors";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 try{
  await limit("control","admin-sso-global","all",500,300);
  await limit("control","admin-sso-ip",clientAddress(req.headers),50,300);
  const {url,transaction}=await begin(req.nextUrl.searchParams.get("fresh")==="1");
  const res=NextResponse.redirect(url,303);
  res.headers.set("Cache-Control","no-store");
  res.headers.set("Referrer-Policy","no-referrer");
  res.cookies.set(flowCookie,transaction,flowOptions);
  return res;
 }catch(error){
  const limited=error instanceof Fault&&error.status===429;
  return NextResponse.json({error:limited?"Terlalu banyak permintaan":"SSO admin belum tersedia"},{status:limited?429:503,headers:{"Cache-Control":"no-store"}});
 }
}
