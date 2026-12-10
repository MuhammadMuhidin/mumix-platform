import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {cookieOptions,SESSION} from "@/modules/auth/secrets";
import {passwordRecovery} from "@/modules/auth/recovery";
import {checkOrigin,requestIp} from "@/shared/page-auth";
import {validPassword} from "@/shared/password-email/recovery.mjs";

const reply=(body:object,status=200)=>NextResponse.json(body,{
  status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"},
});

export async function POST(request:Request){
  try{await checkOrigin(request.headers);}catch{return reply({error:"Akses tidak tersedia."},403);}
  if(!request.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Format tidak didukung."},415);
  const reader=request.body?.getReader();
  if(!reader)return reply({error:"Data tidak valid."},400);
  const decoder=new TextDecoder();
  let body="",length=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>4096){await reader.cancel();return reply({error:"Data terlalu besar."},413);}
      body+=decoder.decode(value,{stream:true});
    }
    body+=decoder.decode();
  }catch{return reply({error:"Data tidak valid."},400);}
  finally{reader.releaseLock();}
  let input:{email?:unknown;token?:unknown;password?:unknown;confirmation?:unknown};
  try{input=JSON.parse(body);}catch{return reply({error:"Data tidak valid."},400);}
  if(!input||typeof input!=="object")return reply({error:"Data tidak valid."},400);
  const ip=await requestIp(request.headers);
  try{
    if(typeof input.email==="string"){
      await passwordRecovery.request(input.email,ip);
      return reply({ok:true});
    }
    if(typeof input.token!=="string"||typeof input.password!=="string"||
        !validPassword(input.password)||input.password!==input.confirmation)
      return reply({error:"Data tidak valid."},400);
    const status=await passwordRecovery.consume(input.token,input.password,ip);
    if(status==="changed")(await cookies()).set(SESSION,"",{...cookieOptions,maxAge:0});
    return reply({status},status==="changed"?200:status==="rate_limited"?429:400);
  }catch{return reply({error:"Permintaan belum dapat diproses."},503);}
}
