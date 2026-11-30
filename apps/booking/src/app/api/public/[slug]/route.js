import {handler,json,reply} from '../../../../server/http.mjs';
import {checkOrigin} from '../../../../server/auth.mjs';
import {publicCatalog} from '../../../../server/public.mjs';
import {availability,createBooking} from '../../../../server/engine.mjs';
export const GET=handler(async(req,{params})=>reply(await publicCatalog((await params).slug)));
export const POST=handler(async(req,{params})=>{checkOrigin(req);const {action,data}=await json(req),{slug}=await params;if(action==='quote')return reply(await availability(slug,data));if(action==='book')return reply(await createBooking(slug,data),201);return reply({error:'Aksi tidak didukung'},400);});
