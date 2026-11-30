import {limit} from '../../../../../server/rate.mjs';
import {handler,reply} from '../../../../../server/http.mjs';
import {checkOrigin} from '../../../../../server/auth.mjs';
import {uploadProof} from '../../../../../server/payments.mjs';
export const POST=handler(async(req,{params})=>{checkOrigin(req);await limit(req,'proof',(await params).token,{global:500,perIp:50,perSubject:15});return reply(await uploadProof((await params).token,req),201);});
