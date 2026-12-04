import {handler,reply} from '../../../server/http.mjs';
import {checkOrigin,logout,cookieName,adminSessionCookie,cookieOptions} from '../../../server/auth.mjs';
import {endSessionUrl,ssoRequired} from '../../../server/admin-sso.mjs';
export const POST=handler(async req=>{checkOrigin(req);const admin=req.nextUrl.searchParams.get('area')==='admin'&&ssoRequired();const name=admin?adminSessionCookie:cookieName;const raw=req.cookies.get(name)?.value;const redirectTo=admin?endSessionUrl():null;await logout(raw);const res=reply({ok:true,redirectTo});res.cookies.set(name,'',{...cookieOptions(),maxAge:0});return res;});
