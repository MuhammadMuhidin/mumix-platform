import {actor,handler,json,reply} from '../../../server/http.mjs';
import {paymentCommand} from '../../../server/payments.mjs';
export const POST=handler(async req=>reply(await paymentCommand(await actor(req,['owner','staff'],true),await json(req))));
