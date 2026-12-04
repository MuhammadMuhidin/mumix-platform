import {handler,json,reply} from '../../../../server/http.mjs';
import {checkOrigin,cookieName,cookieOptions} from '../../../../server/auth.mjs';
import {challengeCookie,verifyLoginChallenge} from '../../../../server/admin-totp.mjs';
import {limit} from '../../../../server/rate.mjs';
export const POST=handler(async req=>{
 checkOrigin(req);
 await limit(req,'admin-totp-login',null,{global:500,perIp:30,seconds:300});
 const input=await json(req);
 const raw=await verifyLoginChallenge(req.cookies.get(challengeCookie)?.value,input?.code);
 const res=reply({ok:true});res.cookies.set(challengeCookie,'',{...cookieOptions(),maxAge:0});
 res.cookies.set(cookieName,raw,cookieOptions());return res;
});
