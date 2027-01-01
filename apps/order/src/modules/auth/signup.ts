import nodemailer from "nodemailer";
import {db,type Tx} from "@/shared/db";
import {config} from "@/shared/config";
import {createSignup,slugCandidate} from "@/shared/password-email/signup.mjs";
import {validSlug} from "@/modules/tenant/slug";
import {digest,hashPassword,opaque,SESSION_SECONDS} from "./secrets";
import {query} from "./recovery";
import {principal} from "./guards";

export async function signupEnabled(){
 const [row]=await db("control").$queryRaw<{enabled:boolean}[]>`SELECT enabled FROM signup_settings WHERE singleton=true`;
 return row?.enabled===true;
}

export async function ownerTrial(token:string|undefined){
 return db("control").$transaction(async tx=>{
  const actor=await principal(tx,token);
  if(!actor||actor.role!=="OWNER"||!actor.tenant_id||actor.must_change_password)throw Error("ACCESS_DENIED");
  const [trial]=await tx.$queryRaw<{started_at:Date;ends_at:Date}[]>`
   SELECT started_at,ends_at FROM signup_trials WHERE tenant_id=${actor.tenant_id}::uuid`;
  return trial??null;
 });
}

export const signup=createSignup<Tx,string>({
 product:"order",
 origin:()=>config().APP_ORIGIN,
 transaction:<T>(work:(tx:Tx)=>Promise<T>)=>db("control").$transaction(work),
 query,
 emailTaken:async(tx,email)=>Boolean(await tx.account.findUnique({where:{username:email},select:{id:true}})),
 hashPassword,
 requireName:true,
 createTransport:nodemailer.createTransport,
 async createTrial(tx,{email,passwordHash,name,days}){
  const [time]=await tx.$queryRaw<{started_at:Date;ends_at:Date}[]>`
   SELECT started_at,started_at+(${days}::int * interval '1 day') AS ends_at
   FROM (SELECT date_trunc('milliseconds',clock_timestamp()) AS started_at) t`;
  let outlet:{id:string}|undefined;
  for(let attempt=0;attempt<30&&!outlet;attempt++){
   const slug=slugCandidate(name,attempt);
   if(!validSlug(slug))continue;
   [outlet]=await tx.$queryRaw<{id:string}[]>`
    INSERT INTO outlets(name,slug,subscription_end) VALUES(${name},${slug},${time.ends_at})
    ON CONFLICT (slug) DO NOTHING RETURNING id`;
  }
  if(!outlet)throw Error("SLUG_UNAVAILABLE");
  const owner=await tx.account.create({data:{
   tenant_id:outlet.id,username:email,password_hash:passwordHash,role:"OWNER",
   must_change_password:false,password_setup_pending:false,email_verified_at:time.started_at,
   password_updated_at:time.started_at,
  },select:{id:true}});
  const session=opaque();
  await tx.$executeRaw`INSERT INTO sessions(token_hash,account_id,expires_at)
   VALUES(${digest(session)},${owner.id}::uuid,clock_timestamp()+(${SESSION_SECONDS}::int * interval '1 second'))`;
  return {tenantId:outlet.id,session,startedAt:time.started_at,endsAt:time.ends_at};
 },
});
