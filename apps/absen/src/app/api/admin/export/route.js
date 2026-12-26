import {NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {sessionCookies} from '../../../../server/auth.mjs';
import {exportHistory} from '../../../../server/admin.mjs';
import {HttpError} from '../../../../server/db.mjs';

export const dynamic='force-dynamic';

export async function GET(req){
 const jar=await cookies();
 const raw=jar.get(sessionCookies.admin)?.value;
 if(!raw)return NextResponse.json({error:'Sesi tidak valid.'},{status:401});
 const params=req.nextUrl.searchParams;
 const q=params.get('q')??'';
 const month=params.get('month')??undefined;
 try{
  const {csv,month:period}=await exportHistory(raw,{q,month});
  return new NextResponse("﻿"+csv,{
   status:200,
   headers:{
    'Content-Type':'text/csv; charset=utf-8',
    'Content-Disposition':`attachment; filename="riwayat-langganan-${period}.csv"`,
    'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff',
   },
  });
 }catch(e){
  if(e instanceof HttpError)return NextResponse.json({error:e.message},{status:e.status});
  return NextResponse.json({error:'Ekspor gagal.'},{status:500});
 }
}
