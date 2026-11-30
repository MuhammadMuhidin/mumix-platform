import {actor,handler,json,reply} from '../../../server/http.mjs';
import {catalog,catalogCommand} from '../../../server/catalog.mjs';
export const GET=handler(async req=>reply(await catalog(await actor(req,['owner']))));
export const POST=handler(async req=>reply(await catalogCommand(await actor(req,['owner'],true),await json(req))));
