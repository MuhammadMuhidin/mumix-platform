import {handler,reply} from '../../../server/http.mjs';
import {checkOrigin,logout,cookieName,cookieOptions,session} from '../../../server/auth.mjs';
import {endSessionUrl} from '../../../server/admin-sso.mjs';
export const POST=handler(async req=>{checkOrigin(req);const raw=req.cookies.get(cookieName)?.value;const current=await session(raw,['admin','owner','staff'],true).catch(()=>null);const redirectTo=current?.sso_sid?endSessionUrl():null;await logout(raw);const res=reply({ok:true,redirectTo});res.cookies.set(cookieName,'',{...cookieOptions(),maxAge:0});return res;});
