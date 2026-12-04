import {NextResponse} from 'next/server';
import {HttpError} from './db.mjs';
import {checkOrigin,cookieName,adminSessionCookie,session} from './auth.mjs';
import {ssoRequired} from "./admin-sso.mjs";
export function reply(data,status=200){return NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});}
export function handler(fn){return async (req,ctx)=>{try{return await fn(req,ctx);}catch(e){if(e instanceof HttpError)return reply({error:e.message},e.status);if(e?.code==='23505')return reply({error:'Data sudah ada'},409);return reply({error:'Terjadi kesalahan sistem'},500);}};}
export async function actor(req,roles,write=false){if(write)checkOrigin(req);const name=roles.length===1&&roles[0]==="admin"&&ssoRequired()?adminSessionCookie:cookieName;return session(req.cookies.get(name)?.value,roles);}
export async function json(req){if(!req.headers.get('content-type')?.startsWith('application/json'))throw new HttpError(415,'Format tidak didukung');if(Number(req.headers.get('content-length')||0)>32768)throw new HttpError(413,'Data terlalu besar');const reader=req.body?.getReader();if(!reader)throw new HttpError(400,'Data kosong');const chunks=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();throw new HttpError(413,'Data terlalu besar');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}const txt=Buffer.concat(chunks).toString('utf8');try{return JSON.parse(txt);}catch{throw new HttpError(400,'JSON tidak valid');}}
