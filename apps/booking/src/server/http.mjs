import {NextResponse} from 'next/server';
import {HttpError} from './db.mjs';
import {checkOrigin,cookieName,session} from './auth.mjs';
export function reply(data,status=200){return NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});}
export function handler(fn){return async (req,ctx)=>{try{return await fn(req,ctx);}catch(e){if(e instanceof HttpError)return reply({error:e.message},e.status);if(e?.code==='23505')return reply({error:'Data sudah ada'},409);return reply({error:'Terjadi kesalahan sistem'},500);}};}
export async function actor(req,roles,write=false){if(write)checkOrigin(req);return session(req.cookies.get(cookieName)?.value,roles);}
export async function json(req){if(!req.headers.get('content-type')?.startsWith('application/json'))throw new HttpError(415,'Format tidak didukung');const txt=await req.text();if(txt.length>32768)throw new HttpError(413,'Data terlalu besar');try{return JSON.parse(txt);}catch{throw new HttpError(400,'JSON tidak valid');}}
