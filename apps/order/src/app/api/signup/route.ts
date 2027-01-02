import {NextResponse} from "next/server";
import {signup} from "@/modules/auth/signup";
import {cookieOptions,sessionCookies,SESSION_SECONDS} from "@/modules/auth/secrets";
import {signupResponses} from "@/shared/password-email/signup.mjs";
import {checkOrigin,requestIp} from "@/shared/page-auth";

const reply=(body:object,status=200)=>NextResponse.json(body,{
 status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"},
});
export async function POST(request:Request){
 try{await checkOrigin(request.headers);}catch{return reply({error:"Akses tidak tersedia."},403);}
 if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return reply({error:"Format tidak didukung."},415);
 const reader=request.body?.getReader();
 if(!reader)return reply({error:"Data tidak valid."},400);
 let body="",length=0;
 const decoder=new TextDecoder();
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
 let input:{action?:unknown;email?:unknown;code?:unknown;proof?:unknown;password?:unknown;name?:unknown};
 try{input=JSON.parse(body);}catch{return reply({error:"Data tidak valid."},400);}
 if(!input||typeof input!=="object")return reply({error:"Data tidak valid."},400);
 try{
  const ip=await requestIp(request.headers);
  const result=input.action==="request"?{status:await signup.request(input.email,ip)}:
   input.action==="verify"?await signup.verify({email:input.email,code:input.code},ip):
   input.action==="complete"?await signup.complete({email:input.email,proof:input.proof,password:input.password,name:input.name},ip):{status:"invalid" as const};
  const [status,message]=signupResponses[result.status];
  if(result.status!=="sent"&&result.status!=="verified"&&result.status!=="created")return reply({error:message},status);
  if(result.status==="verified"&&(!("proof" in result)||typeof result.proof!=="string"))throw Error("MISSING_SIGNUP_PROOF");
  if(result.status==="created"&&(!("session" in result)||typeof result.session!=="string"))throw Error("MISSING_SIGNUP_SESSION");
  const response=reply(result.status==="verified"&&"proof" in result?{message,proof:result.proof}:{message},status);
  if(result.status==="created"&&"session" in result&&result.session)
   response.cookies.set(sessionCookies.customer,result.session,{...cookieOptions,maxAge:SESSION_SECONDS});
  return response;
 }catch{return reply({error:"Permintaan belum dapat diproses."},503);}
}
