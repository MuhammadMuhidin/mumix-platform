import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { call } from '@/lib/backend';
import { trustedClientIp } from '@/lib/trusted-client-ip';
export async function GET(request: NextRequest){
 if(process.env.ADMIN_SSO_ENABLED!=='1')return new NextResponse('SSO unavailable',{status:503});
 try{
  const flow=await call('auth','/auth/sso/start',z.strictObject({url:z.url(),transaction:z.string().max(2048)}),{method:'POST',body:{fresh:request.nextUrl.searchParams.get('fresh')==='1'},clientIp:await trustedClientIp(),timeout:15000});
  const url=new URL(flow.url);
  if(url.origin!=='https://auth.mumix.biz.id'||url.pathname!=='/realms/mumix-admin/protocol/openid-connect/auth')throw new Error('Unexpected identity provider');
  const response=NextResponse.redirect(url);response.headers.set('Cache-Control','no-store');response.headers.set('Referrer-Policy','no-referrer');
  response.cookies.set('__Host-mumix-wedding-sso-flow',flow.transaction,{secure:true,httpOnly:true,sameSite:'lax',path:'/',maxAge:300});return response;
 }catch{return new NextResponse('SSO unavailable',{status:503,headers:{'Cache-Control':'no-store'}});}
}
