import {handler,json,reply} from '../../../server/http.mjs';
import {checkOrigin,login,cookieName,cookieOptions} from '../../../server/auth.mjs';
export const POST=handler(async req=>{checkOrigin(req);const {username,password}=await json(req);const result=await login(username,password);const res=reply({role:result.role});res.cookies.set(cookieName,result.raw,cookieOptions());return res;});
