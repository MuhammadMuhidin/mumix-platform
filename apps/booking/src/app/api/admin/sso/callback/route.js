import {NextResponse} from 'next/server';
import {finish,flowCookie,flowOptions} from '../../../../../server/admin-sso.mjs';
import {issueAdminSession} from '../../../../../server/admin-sso-session.mjs';
import {adminSessionCookie,cookieOptions} from '../../../../../server/auth.mjs';
export const dynamic='force-dynamic';
export async function GET(req){
 let res;
 try{const claims=await finish(req.url,req.cookies.get(flowCookie)?.value);const raw=await issueAdminSession(claims);res=NextResponse.redirect(new URL('/dashboard?area=admin',process.env.APP_ORIGIN),303);res.cookies.set(adminSessionCookie,raw,{...cookieOptions(),maxAge:300});}
 catch{res=new NextResponse('<!doctype html><html lang="id"><meta charset="utf-8"><title>Masuk admin</title><p>Masuk admin ditolak. Setelah mendaftarkan TOTP, masuk kembali dengan kode baru.</p><a href="/api/admin/sso/start?fresh=1">Masuk kembali</a>',{status:403,headers:{'Content-Type':'text/html; charset=utf-8'}});}
 res.cookies.set(flowCookie,'',{...flowOptions,maxAge:0});res.headers.set('Cache-Control','no-store');res.headers.set('Referrer-Policy','no-referrer');return res;
}
