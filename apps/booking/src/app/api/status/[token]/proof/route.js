import {handler,reply} from '../../../../../server/http.mjs';
import {checkOrigin} from '../../../../../server/auth.mjs';
import {uploadProof} from '../../../../../server/payments.mjs';
export const POST=handler(async(req,{params})=>{checkOrigin(req);return reply(await uploadProof((await params).token,req),201);});
