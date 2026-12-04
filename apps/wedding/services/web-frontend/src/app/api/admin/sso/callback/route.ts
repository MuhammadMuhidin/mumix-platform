import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { call } from '@/lib/backend';
import { user, sessionToken } from '@/lib/contracts';
import { adminSessionCookie } from '@/lib/session';
const flowCookie='__Host-mumix-wedding-sso-flow';
export async function GET(request:NextRequest){
 let response:NextResponse;
 try{
  if(process.env.ADMIN_SSO_ENABLED!=='1')throw new Error('SSO unavailable');
  const transaction=request.cookies.get(flowCookie)?.value;if(!transaction)throw new Error('Missing transaction');
  const result=await call('auth','/auth/sso/callback',z.strictObject({user,sessionToken,expiresIn:z.int().positive().max(300)}),{method:'POST',body:{url:request.url,transaction},timeout:15000});
  if(result.user.role!=='ADMIN')throw new Error('Admin required');
  response=NextResponse.redirect('https://wedding.mumix.biz.id/admin');
  response.cookies.set(adminSessionCookie,result.sessionToken,{secure:true,httpOnly:true,sameSite:'lax',path:'/',maxAge:result.expiresIn});
 }catch{response=new NextResponse('<!doctype html><html lang="id"><meta charset="utf-8"><title>Masuk admin</title><p>Masuk admin ditolak. Setelah mendaftarkan TOTP, masuk kembali dengan kode baru.</p><a href="/api/admin/sso/start?fresh=1">Masuk kembali</a>',{status:401,headers:{'Content-Type':'text/html; charset=utf-8'}});}
 response.cookies.set(flowCookie,'',{secure:true,httpOnly:true,sameSite:'lax',path:'/',maxAge:0});response.headers.set('Cache-Control','no-store');response.headers.set('Referrer-Policy','no-referrer');return response;
}
