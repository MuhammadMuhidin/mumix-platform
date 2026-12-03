import {NextResponse,type NextRequest} from "next/server";
import {logoutClaims} from "@/modules/auth/admin-sso.mjs";
import {revokeAdminSession} from "@/modules/auth/admin-sso-session";
export const dynamic="force-dynamic";
export async function POST(req:NextRequest){
 const invalid=()=>NextResponse.json({error:"Invalid logout"},{status:400,headers:{"Cache-Control":"no-store"}});
 if(!req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")||!req.body)return invalid();
 try{const reader=req.body.getReader();let bytes=0;const chunks:Buffer[]=[];try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>32768){await reader.cancel();throw Error("Too large");}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 const params=new URLSearchParams(Buffer.concat(chunks).toString());if(params.getAll("logout_token").length!==1)throw Error("Invalid logout");await revokeAdminSession(await logoutClaims(params.get("logout_token")));return NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});}catch{return invalid();}
}
