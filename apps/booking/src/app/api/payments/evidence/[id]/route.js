import {actor,handler,reply} from '../../../../../server/http.mjs';
import {uploadEvidence,getEvidence} from '../../../../../server/payments.mjs';
export const POST=handler(async(req,{params})=>reply(await uploadEvidence(await actor(req,['owner','staff'],true),(await params).id,req),201));
export const GET=handler(async(req,{params})=>getEvidence(await actor(req,['owner','staff']),(await params).id,new URL(req.url).searchParams.get('kind')));
