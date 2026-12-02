import {actor,handler,json,reply} from '../../../server/http.mjs';
import {lifecycleCommand,operatorChangePreview} from '../../../server/lifecycle.mjs';
export const POST=handler(async req=>{
 const a=await actor(req,['owner','staff'],true),input=await json(req);
 if(input.action==='dates'||input.action==='slots')return reply(await operatorChangePreview(a,new URL(req.url).searchParams.get('bookingId'),input.action,input.data));
 return reply(await lifecycleCommand(a,input));
});
