import {handler,reply} from '../../../../server/http.mjs';
import {status} from '../../../../server/public.mjs';
export const GET=handler(async(req,{params})=>reply(await status((await params).token)));
