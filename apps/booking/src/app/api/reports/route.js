import {actor,handler,json,reply} from '../../../server/http.mjs';
import {report} from '../../../server/report.mjs';
import {exportResponse} from '../../../server/export.mjs';
export const POST=handler(async req=>{const a=await actor(req,['owner','staff'],true),{filter,format}=await json(req);const doc=await report(a,filter);return format?exportResponse(doc,format):reply(doc);});
