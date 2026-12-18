import {handler,checkOrigin,json,reply,clientKey} from '../../../server/http.mjs';
import {privateStatus} from '../../../server/portal.mjs';
export const POST=handler(async req=>{checkOrigin(req);return reply(await privateStatus(await json(req),clientKey(req)));});
