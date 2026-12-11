// @ts-nocheck
import {handler,json,reply} from '../../../server/http.mjs';
import {checkOrigin,login,sessionCookies,cookieOptions} from '../../../server/auth.mjs';
import {limit} from '../../../server/rate.mjs';
export const POST=handler(async req=>{checkOrigin(req);await limit(req,'login',null,{global:500,perIp:100,seconds:900});const {username,password,area}=await json(req);const context=area==="admin"?"admin":"customer";const result=await login(username,password,context);const res=reply({role:result.role});res.cookies.set(sessionCookies[context],result.raw,cookieOptions());return res;});
