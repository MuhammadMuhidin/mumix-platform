import {actor,handler,json,reply} from '../../../server/http.mjs';
import {HttpError} from '../../../server/db.mjs';
import {createSession,deactivateSession} from '../../../server/engine.mjs';
export const POST=handler(async req=>{const a=await actor(req,['owner'],true);const x=await json(req);if(x.preview===true&&x.action!=='deactivate')throw new HttpError(400,'Pratinjau tidak didukung');return reply(x.action==='deactivate'?await deactivateSession(a,x.id,x.preview===true):await createSession(a,x.data));});
