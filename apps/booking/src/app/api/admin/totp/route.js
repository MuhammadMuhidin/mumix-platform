import {handler,json,reply,actor} from '../../../../server/http.mjs';
import {cookieName,cookieOptions,checkOrigin} from '../../../../server/auth.mjs';
import {totpStatus,configureTotp,challengeCookie} from '../../../../server/admin-totp.mjs';
import {limit} from '../../../../server/rate.mjs';
export const GET=handler(async req=>reply(await totpStatus(await actor(req,['admin']))));
export const POST=handler(async req=>{
 checkOrigin(req);const admin=await actor(req,['admin'],true);
 await limit(req,'admin-totp-config',admin.id,{global:200,perIp:30,perSubject:10,seconds:900});
 const input=await json(req);
 const result=await configureTotp(admin,input?.password,input?.action,input?.code,input?.enrollmentId);
 const res=reply(result);
 if(input.action!=='begin'){
  res.cookies.set(cookieName,'',{...cookieOptions(),maxAge:0});
  res.cookies.set(challengeCookie,'',{...cookieOptions(),maxAge:0});
 }
 return res;
});
