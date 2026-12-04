import {NextResponse} from "next/server";
import {z} from "zod";
import {checkOrigin,sessionToken,requestIp} from "@/shared/page-auth";
import {identity} from "@/modules/auth/guards";
import {rateLimit} from "@/modules/auth/service";
import {configureTotp,TOTP_CHALLENGE} from "@/modules/auth/admin-totp";
import {SESSION,cookieOptions} from "@/modules/auth/secrets";
const schema=z.strictObject({operation:z.enum(["begin","enable","disable"]),password:z.string().min(1).max(128),code:z.string().max(32).optional(),enrollmentId:z.string().max(64).optional()});
export async function POST(request:Request){
 const headers={"Cache-Control":"private, no-store"};
 try{
  await checkOrigin();
  const raw=await sessionToken(),actor=await identity(raw);
  if(!actor||actor.role!=="ADMIN"||actor.must_change_password)return NextResponse.json({error:"Akses ditolak."},{status:403,headers});
  await rateLimit("totp-config:"+actor.account_id,10);
  await rateLimit("totp-config-ip:"+await requestIp(),50);
  if(!request.headers.get("content-type")?.startsWith("application/json"))return NextResponse.json({error:"Format tidak valid."},{status:415,headers});
  const reader=request.body?.getReader();if(!reader)throw Error();
  const decoder=new TextDecoder();let body="",bytes=0;
  for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>4096){await reader.cancel();return NextResponse.json({error:"Data terlalu besar."},{status:413,headers});}body+=decoder.decode(part.value,{stream:true});}
  body+=decoder.decode();const i=schema.parse(JSON.parse(body));
  const result=await configureTotp(raw,i.password,i.operation,i.code??"",i.enrollmentId??"");
  const response=NextResponse.json(result,{headers});
  if(i.operation!=="begin"){response.cookies.set(SESSION,"",{...cookieOptions,maxAge:0});response.cookies.set(TOTP_CHALLENGE,"",{...cookieOptions,maxAge:0});}
  return response;
 }catch{return NextResponse.json({error:"Verifikasi gagal. Periksa kredensial atau mulai kembali."},{status:400,headers});}
}
