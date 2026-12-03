import {NextResponse} from 'next/server';
import {finish,flowCookie,flowOptions} from '../../../../../server/admin-sso.mjs';
import {issueAdminSession} from '../../../../../server/admin-sso-session.mjs';
import {cookieName,cookieOptions} from '../../../../../server/auth.mjs';
export const dynamic='force-dynamic';
export async function GET(req){
 let res;
 try{const claims=await finish(req.url,req.cookies.get(flowCookie)?.value);const raw=await issueAdminSession(claims);res=NextResponse.redirect(new URL('/dashboard',process.env.APP_ORIGIN),303);res.cookies.set(cookieName,raw,{...cookieOptions(),maxAge:300});}
 catch{res=NextResponse.json({error:'Autentikasi admin tidak tersedia atau ditolak'},{status:403});}
 res.cookies.set(flowCookie,'',{...flowOptions,maxAge:0});res.headers.set('Cache-Control','no-store');res.headers.set('Referrer-Policy','no-referrer');return res;
}
