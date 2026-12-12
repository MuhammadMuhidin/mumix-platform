// @ts-nocheck
import {handler,json,reply} from '../../../server/http.mjs';
import {checkOrigin,login,sessionCookies,cookieOptions} from '../../../server/auth.mjs';
import {limit} from '../../../server/rate.mjs';
export const POST=handler(async req=>{checkOrigin(req);await limit(req,'login',null,{global:500,perIp:100,seconds:900});const {username,password,area}=await json(req);const requested=area==="admin"||area==="customer"?area:"auto";const result=await login(username,password,requested,{admin:req.cookies.get(sessionCookies.admin)?.value,customer:req.cookies.get(sessionCookies.customer)?.value});const context=result.role==="admin"?"admin":"customer";const res=reply({role:result.role});res.cookies.set(sessionCookies[context],result.raw,cookieOptions());return res;});
