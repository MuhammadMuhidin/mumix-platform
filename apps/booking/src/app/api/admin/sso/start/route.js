import {NextResponse} from 'next/server';
import {begin,flowCookie,flowOptions} from '../../../../../server/admin-sso.mjs';
import {handler,reply} from '../../../../../server/http.mjs';
import {limit} from '../../../../../server/rate.mjs';
export const dynamic='force-dynamic';
export const GET=handler(async req=>{
 await limit(req,'admin-sso-start',null,{global:500,perIp:50,seconds:300});
 try{const {url,transaction}=await begin(req.nextUrl.searchParams.get('fresh')==='1');const res=NextResponse.redirect(url,303);res.headers.set('Cache-Control','no-store');res.headers.set('Referrer-Policy','no-referrer');res.cookies.set(flowCookie,transaction,flowOptions);return res;}catch{return reply({error:'SSO admin belum tersedia'},503);}
});
