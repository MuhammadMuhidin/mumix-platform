import {actor,handler,json,reply} from '../../../server/http.mjs';
import {adminList,adminCommand} from '../../../server/admin.mjs';
export const GET=handler(async req=>{await actor(req,['admin']);return reply(await adminList());});
export const POST=handler(async req=>{const a=await actor(req,['admin'],true);return reply(await adminCommand(a,await json(req)));});
