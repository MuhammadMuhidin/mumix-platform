import {handler,json,reply} from '../../../../server/http.mjs';
import {checkOrigin} from '../../../../server/auth.mjs';
import {publicCatalog} from '../../../../server/public.mjs';
import {availability,createBooking,publicSlots,bookingDates} from '../../../../server/engine.mjs';
import {limit} from '../../../../server/rate.mjs';
export const GET=handler(async(req,{params})=>reply(await publicCatalog((await params).slug)));
export const POST=handler(async(req,{params})=>{checkOrigin(req);const {action,data}=await json(req),{slug}=await params;if(action==='dates'){await limit(req,'booking_dates',slug,{global:600,perIp:60,perSubject:120});return reply(await bookingDates(slug,data));}if(action==='slots'){await limit(req,'booking_slots',slug,{global:800,perIp:90,perSubject:180});return reply(await publicSlots(slug,data));}if(action==='quote'){await limit(req,'quote',slug,{global:2000,perIp:240,perSubject:300});return reply(await availability(slug,data));}if(action==='book'){await limit(req,'book',slug,{global:1000,perIp:50,perSubject:120});return reply(await createBooking(slug,data),201);}return reply({error:'Aksi tidak didukung'},400);});
