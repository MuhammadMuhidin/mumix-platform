import {handler,json,reply} from '../../../../../server/http.mjs';
import {checkOrigin} from '../../../../../server/auth.mjs';
import {publicCancel,publicChange,changeOptions} from '../../../../../server/lifecycle.mjs';
export const GET=handler(async(req,{params})=>reply(await changeOptions((await params).token)));
export const POST=handler(async(req,{params})=>{checkOrigin(req);const {token}=await params,{action,data}=await json(req);if(action==='cancel')return reply(await publicCancel(token,data));if(action==='reschedule')return reply(await publicChange(token,data));return reply({error:'Aksi tidak didukung'},400);});
