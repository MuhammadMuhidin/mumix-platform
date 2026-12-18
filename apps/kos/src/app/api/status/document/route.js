import {handler,checkOrigin,json,clientKey} from '../../../../server/http.mjs';
import {privateDocument} from '../../../../server/private-document.mjs';
import {exportResponse} from '../../../../server/export.mjs';
export const POST=handler(async req=>{checkOrigin(req);return exportResponse(await privateDocument(await json(req),clientKey(req)),'pdf');});
