import { NextResponse } from 'next/server';
import { z } from 'zod';
import { call } from '@/lib/backend';
export async function POST(request:Request){
 if(process.env.ADMIN_SSO_ENABLED!=='1')return new NextResponse(null,{status:503});
 try{
  if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))throw new Error('Invalid content type');
  const reader=request.body?.getReader();if(!reader)throw new Error('Missing body');let size=0;const chunks:Uint8Array[]=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>20000){await reader.cancel();throw new Error('Body too large');}chunks.push(value);}
  const body=new URLSearchParams(Buffer.concat(chunks).toString('utf8')),values=body.getAll('logout_token');if(values.length!==1||!values[0]||values[0].length>16384)throw new Error('Invalid logout');
  await call('auth','/auth/sso/backchannel-logout',z.null(),{method:'POST',body:{token:values[0]},timeout:15000});return new NextResponse(null,{status:200});
 }catch{return new NextResponse(null,{status:400,headers:{'Cache-Control':'no-store'}});}
}
