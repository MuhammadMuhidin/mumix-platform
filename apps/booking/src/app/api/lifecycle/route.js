import {actor,handler,json,reply} from '../../../server/http.mjs';
import {lifecycleCommand} from '../../../server/lifecycle.mjs';
export const POST=handler(async req=>reply(await lifecycleCommand(await actor(req,['owner','staff'],true),await json(req))));
