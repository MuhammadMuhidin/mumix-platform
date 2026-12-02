import {actor,handler,json,reply} from '../../../server/http.mjs';
import {publicCatalog} from '../../../server/public.mjs';
import {availability,createBooking,manualSlots,bookingDates} from '../../../server/engine.mjs';
import {listBookings,operatorDetail,attendance} from '../../../server/operator.mjs';
export const GET=handler(async req=>reply(await publicCatalog(null,await actor(req,['owner','staff']))));
export const POST=handler(async req=>{const a=await actor(req,['owner','staff'],true),{action,data}=await json(req);if(action==='list')return reply(await listBookings(a,data));if(action==='detail')return reply(await operatorDetail(a,data.id));if(action==='quote')return reply(await availability(null,data,a));if(action==='dates')return reply(await bookingDates(null,data,a));if(action==='slots')return reply(await manualSlots(a,data));if(action==='book')return reply(await createBooking(null,data,a),201);if(action==='attendance')return reply(await attendance(a,data));return reply({error:'Aksi tidak didukung'},400);});
