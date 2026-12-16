import {handler,reply,clientKey} from '../../../../server/http.mjs';
import {publicRooms} from '../../../../server/portal.mjs';
export const dynamic='force-dynamic';
export const GET=handler(async(req,ctx)=>reply(await publicRooms((await ctx.params).slug,Number(req.nextUrl.searchParams.get('page')??1),clientKey(req))));
