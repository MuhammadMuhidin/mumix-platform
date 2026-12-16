// @ts-nocheck
import {handler,json,reply} from '../../../server/http.mjs';
import {changePassword,checkOrigin,session,sessionCookies,cookieOptions,SESSION_SECONDS} from '../../../server/auth.mjs';
import {limit} from '../../../server/rate.mjs';
import {HttpError} from '../../../server/db.mjs';
export const POST=handler(async req=>{
 checkOrigin(req);const area=req.nextUrl.searchParams.get('area')==='admin'?'admin':'customer';const name=sessionCookies[area];const admin=await session(req.cookies.get(name)?.value,area==='admin'?['admin']:['owner','staff'],true);
 await limit(req,'self-password-change',admin.id,{global:200,perIp:30,perSubject:10,seconds:900});
 const input=await json(req);
 if(!input||typeof input!=='object'||Object.keys(input).length!==3||typeof input.current!=='string'||typeof input.password!=='string'||input.password!==input.confirmation)throw new HttpError(400,'Konfirmasi kata sandi tidak cocok atau data tidak valid');
 const raw=await changePassword(req.cookies.get(name)?.value,admin,input.current,input.password);
 const res=reply({ok:true,passwordChanged:!raw});res.cookies.set(name,raw??'',{...cookieOptions(),maxAge:raw?SESSION_SECONDS:0});return res;
});
