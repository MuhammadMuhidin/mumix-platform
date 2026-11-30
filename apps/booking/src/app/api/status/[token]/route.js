import {limit} from '../../../../server/rate.mjs';
import {handler,reply} from '../../../../server/http.mjs';
import {status} from '../../../../server/public.mjs';
export const GET=handler(async(req,{params})=>{const {token}=await params;await limit(req,'status',token,{global:10000,perIp:1200,perSubject:150});return reply(await status(token));});
