import {handler,reply,raw} from '../../../../server/http.mjs';
import {lookup} from '../../../../server/read.mjs';
export const dynamic='force-dynamic';
export const GET=handler(async req=>reply(await lookup(raw(req),{kind:req.nextUrl.searchParams.get('kind'),q:req.nextUrl.searchParams.get('q')??'',page:Number(req.nextUrl.searchParams.get('page')??1)})));
