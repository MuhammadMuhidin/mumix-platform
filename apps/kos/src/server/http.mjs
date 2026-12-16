import {NextResponse} from 'next/server';
import {isIP} from 'node:net';
import {HttpError} from './db.mjs';
import {sessionCookies,cookieOptions,login,logout,changePassword} from './auth.mjs';
export function reply(data,status=200){return NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});}
export function handler(fn){return async(req,ctx)=>{try{return await fn(req,ctx);}catch(e){if(e instanceof HttpError)return reply({error:e.message},e.status);if(['23505','23503','23514','23P01','40001'].includes(e?.code))return reply({error:'Perubahan bertentangan dengan keadaan saat ini.'},409);return reply({error:'Terjadi kesalahan sistem.'},500);}};}
export function checkOrigin(req){if(!process.env.APP_ORIGIN||req.headers.get('origin')!==new URL(process.env.APP_ORIGIN).origin)throw new HttpError(403,'Permintaan ditolak.');}
export function clientKey(req){const ip=req.headers.get('x-real-ip');return process.env.TRUST_PROXY_IP==='yes'&&ip&&isIP(ip)?ip:'untrusted';}
export function areaOf(req){return req.nextUrl.searchParams.get('area')==='admin'?'admin':'customer';}
export function raw(req,area='customer'){return req.cookies.get(sessionCookies[area])?.value;}
export async function json(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')??''))throw new HttpError(415,'Format tidak didukung.');
 if(Number(req.headers.get('content-length')||0)>32768)throw new HttpError(413,'Data terlalu besar.');
 const reader=req.body?.getReader();if(!reader)throw new HttpError(400,'Data kosong.');
 let size=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();throw new HttpError(413,'Data terlalu besar.');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{throw new HttpError(400,'Data tidak valid.');}
}
export const loginRoute=handler(async req=>{checkOrigin(req);const input=await json(req);const r=await login({username:input.username,password:input.password,ip:clientKey(req),oldByArea:{admin:raw(req,'admin'),customer:raw(req)}});const res=reply({role:r.actor.role,mustChangePassword:r.actor.must_change_password});res.cookies.set(sessionCookies[r.area],r.token,cookieOptions());return res;});
export const logoutRoute=handler(async req=>{checkOrigin(req);const area=areaOf(req);await logout(raw(req,area),area);const res=reply({ok:true});res.cookies.set(sessionCookies[area],'',{...cookieOptions(),maxAge:0});return res;});
export const passwordRoute=handler(async req=>{checkOrigin(req);const area=areaOf(req),input=await json(req);if(Object.keys(input).length!==3||typeof input.current!=='string'||typeof input.password!=='string'||input.password!==input.confirmation)throw new HttpError(400,'Konfirmasi kata sandi tidak cocok.');const token=await changePassword(raw(req,area),input.current,input.password,area);const res=reply({ok:true,passwordChanged:!token});res.cookies.set(sessionCookies[area],token??'',{...cookieOptions(),maxAge:token?cookieOptions().maxAge:0});return res;});
export function actionRoute(actions,area='customer'){return handler(async req=>{checkOrigin(req);const {action,input}=await json(req);if(typeof action!=='string'||!Object.hasOwn(actions,action))throw new HttpError(400,'Tindakan tidak tersedia.');return reply(await actions[action](raw(req,area),input));});}
