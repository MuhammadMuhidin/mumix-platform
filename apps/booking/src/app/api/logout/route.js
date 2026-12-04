import {handler,reply} from '../../../server/http.mjs';
import {checkOrigin,logout,cookieName,cookieOptions} from '../../../server/auth.mjs';
import {challengeCookie,cancelChallenge} from '../../../server/admin-totp.mjs';
export const POST=handler(async req=>{checkOrigin(req);await logout(req.cookies.get(cookieName)?.value);await cancelChallenge(req.cookies.get(challengeCookie)?.value);const res=reply({ok:true});res.cookies.set(challengeCookie,'',{...cookieOptions(),maxAge:0});res.cookies.set(cookieName,'',{...cookieOptions(),maxAge:0});return res;});
