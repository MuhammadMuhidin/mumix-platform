import {handler,reply,raw} from '../../../../server/http.mjs';
import {qr} from '../../../../server/service.mjs';
export const dynamic='force-dynamic';
export const GET=handler(async req=>reply(await qr(raw(req))));
