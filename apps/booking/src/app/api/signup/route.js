import {z} from 'zod';
import {handler,json,reply} from '../../../server/http.mjs';
import {checkOrigin,logout,sessionCookies,cookieOptions} from '../../../server/auth.mjs';
import {clientKey,limit} from '../../../server/rate.mjs';
import {HttpError} from '../../../server/db.mjs';
import {signup} from '../../../server/signup.mjs';
import {signupResponses} from '../../../shared/password-email/signup.mjs';

const email=z.string().max(320);
const body=z.discriminatedUnion('action',[
 z.object({action:z.literal('request'),email}).strict(),
 z.object({action:z.literal('verify'),email,code:z.string().max(6)}).strict(),
 z.object({action:z.literal('complete'),email,proof:z.string().max(64),password:z.string().max(256),name:z.string().max(200)}).strict(),
]);

async function complete(input,ip){
 try{return await signup.complete(input,ip);}
 // An administrator can claim the address between the eligibility check and the insert.
 catch(error){if(error?.code==='23505')return {status:'invalid_code'};throw error;}
}

export const POST=handler(async req=>{
 checkOrigin(req);
 await limit(req,'signup',null,{global:500,perIp:100,seconds:900});
 const parsed=body.safeParse(await json(req));
 if(!parsed.success)throw new HttpError(400,'Data tidak valid');
 const data=parsed.data,ip=clientKey(req);
 const result=data.action==='request'?{status:await signup.request(data.email,ip)}
  :data.action==='verify'?await signup.verify({email:data.email,code:data.code},ip)
  :await complete({email:data.email,proof:data.proof,password:data.password,name:data.name},ip);
 const [status,message]=signupResponses[result.status];
 if(status!==200)return reply({error:message},status);
 const response=reply({message,...(result.proof?{proof:result.proof}:{})});
 if(result.session){
  response.cookies.set(sessionCookies.customer,result.session,cookieOptions());
  // The account already exists; failing here would strand the new owner.
  await logout(req.cookies.get(sessionCookies.customer)?.value,'customer').catch(()=>console.error('[signup] Sesi lama gagal dicabut.'));
 }
 return response;
});
