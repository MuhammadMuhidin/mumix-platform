import {handler,json,reply,checkOrigin,clientKey,raw} from '../../../../server/http.mjs';
import {HttpError} from '../../../../server/db.mjs';
import {signup} from '../../../../server/signup.mjs';
import {cookieOptions,sessionCookies,logout} from '../../../../server/auth.mjs';
import {signupResponses} from '../../../../shared/password-email/signup.mjs';

export const dynamic='force-dynamic';
export const POST=handler(async req=>{
 checkOrigin(req);
 const input=await json(req);
 const ip=clientKey(req);
 if(input.action==='request'){
  const status=await signup.request(input.email,ip);
  const [httpStatus,message]=signupResponses[status];
  return reply(httpStatus<400?{message}:{error:message},httpStatus);
 }
 if(input.action==='verify'){
  const result=await signup.verify(input,ip);
  if(result.status==='verified')return reply({proof:result.proof,message:'Kode terverifikasi.'});
  const [httpStatus,message]=signupResponses[result.status];
  return reply({error:message},httpStatus);
 }
 if(input.action==='complete'){
  const result=await signup.complete(input,ip);
  if(result.status==='created'){
   if(!result.session)throw new Error('SIGNUP_SESSION_MISSING');
   await logout(raw(req),'customer');
   const res=reply({message:signupResponses.created[1]});
   res.cookies.set(sessionCookies.customer,result.session,cookieOptions());
   return res;
  }
  const [httpStatus,message]=signupResponses[result.status];
  return reply({error:message},httpStatus);
 }
 throw new HttpError(400,'Tindakan tidak tersedia.');
});
