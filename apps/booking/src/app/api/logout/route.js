// @ts-nocheck
import {handler,reply} from '../../../server/http.mjs';
import {checkOrigin,logout,sessionCookies,cookieOptions} from '../../../server/auth.mjs';
export const POST=handler(async req=>{checkOrigin(req);const area=req.nextUrl.searchParams.get('area')==='admin'?'admin':'customer';const name=sessionCookies[area];await logout(req.cookies.get(name)?.value,area);const res=reply({ok:true});res.cookies.set(name,'',{...cookieOptions(),maxAge:0});return res;});
