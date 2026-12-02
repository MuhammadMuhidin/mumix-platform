import {actor,handler,json,reply} from '../../../server/http.mjs';
import {catalog,catalogCommand,catalogCalendar} from '../../../server/catalog.mjs';
export const GET=handler(async req=>{const a=await actor(req,['owner']),url=new URL(req.url);return reply(url.searchParams.has('calendar')?await catalogCalendar(a,url.searchParams.get('calendar'),url.searchParams.get('kind'),url.searchParams.get('period')??'week'):await catalog(a));});
export const POST=handler(async req=>{const a=await actor(req,['owner'],true),{preview,...body}=await json(req);return reply(await catalogCommand(a,body,preview===true));});
