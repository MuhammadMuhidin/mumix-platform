import {saveRefundDestination} from '../../../../../server/refund-destination.mjs';
import {limit} from '../../../../../server/rate.mjs';
import {handler,json,reply} from '../../../../../server/http.mjs';
import {checkOrigin} from '../../../../../server/auth.mjs';
import {publicCancel,publicChange,changeOptions,changePreview} from '../../../../../server/lifecycle.mjs';
export const GET=handler(async(req,{params})=>reply(await changeOptions((await params).token)));
export const POST=handler(async(req,{params})=>{checkOrigin(req);const {token}=await params,{action,data}=await json(req);if(action==='dates'||action==='slots'){await limit(req,'change_preview',token,{global:500,perIp:90,perSubject:90});return reply(await changePreview(token,action,data));}await limit(req,'change',token,{global:500,perIp:50,perSubject:20});if(action==='refund_destination')return reply(await saveRefundDestination(token,data));if(action==='cancel')return reply(await publicCancel(token,data));if(action==='reschedule')return reply(await publicChange(token,data));return reply({error:'Aksi tidak didukung'},400);});
