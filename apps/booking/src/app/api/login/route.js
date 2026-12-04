import {handler,json,reply} from '../../../server/http.mjs';
import {checkOrigin,login,cookieName,cookieOptions,logout} from '../../../server/auth.mjs';
import {challengeCookie,cancelChallenge} from '../../../server/admin-totp.mjs';
import {limit} from '../../../server/rate.mjs';
export const POST=handler(async req=>{
 checkOrigin(req);await limit(req,'login',null,{global:500,perIp:100,seconds:900});
 const {username,password}=await json(req);
 const result=await login(username,password);
 if(result.challenge){
  await logout(req.cookies.get(cookieName)?.value);
  const res=reply({totpRequired:true});
  res.cookies.set(cookieName,'',{...cookieOptions(),maxAge:0});
  res.cookies.set(challengeCookie,result.challenge,{...cookieOptions(),maxAge:300});
  return res;
 }
 await cancelChallenge(req.cookies.get(challengeCookie)?.value);
 const res=reply({role:result.role});
 res.cookies.set(challengeCookie,'',{...cookieOptions(),maxAge:0});
 res.cookies.set(cookieName,result.raw,cookieOptions());return res;
});
