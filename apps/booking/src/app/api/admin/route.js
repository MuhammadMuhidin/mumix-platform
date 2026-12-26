import {actor,handler,json,reply} from '../../../server/http.mjs';
import {adminList,adminCommand,adminSubscriptionHistory,adminMonitoring} from '../../../server/admin.mjs';
export const GET=handler(async req=>{const a=await actor(req,['admin']);const params=new URL(req.url).searchParams;if(params.has('historyTenant'))return reply(await adminSubscriptionHistory(a,params.get('historyTenant'),Number(params.get('page')||1)));if(params.has('monitoring'))return reply(await adminMonitoring(a,params.get('q')||'',Number(params.get('page')||1)));return reply(await adminList());});
export const POST=handler(async req=>{const a=await actor(req,['admin'],true);const {preview,...body}=await json(req);return reply(await adminCommand(a,body,preview===true));});
