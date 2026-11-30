import {actor,handler,json,reply} from '../../../server/http.mjs';
import {createSession,deactivateSession} from '../../../server/engine.mjs';
export const POST=handler(async req=>{const a=await actor(req,['owner'],true);const x=await json(req);return reply(x.action==='deactivate'?await deactivateSession(a,x.id):await createSession(a,x.data));});
