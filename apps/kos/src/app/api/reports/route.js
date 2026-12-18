import {handler,checkOrigin,json,raw,reply} from '../../../server/http.mjs';
import {report} from '../../../server/report.mjs';
import {exportResponse} from '../../../server/export.mjs';
export const POST=handler(async req=>{checkOrigin(req);const {filter,format}=await json(req);const doc=await report(raw(req),filter);return format?exportResponse(doc,format):reply(doc);});
