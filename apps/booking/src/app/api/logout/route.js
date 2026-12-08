// @ts-nocheck
import {handler,reply} from '../../../server/http.mjs';
import {checkOrigin,logout,cookieName,cookieOptions} from '../../../server/auth.mjs';
export const POST=handler(async req=>{checkOrigin(req);await logout(req.cookies.get(cookieName)?.value);const res=reply({ok:true});res.cookies.set(cookieName,'',{...cookieOptions(),maxAge:0});return res;});
