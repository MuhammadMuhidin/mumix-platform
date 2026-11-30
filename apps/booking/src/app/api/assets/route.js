import {actor,handler,reply} from '../../../server/http.mjs';
import {uploadAsset,publicAsset} from '../../../server/assets.mjs';
export const POST=handler(async req=>reply(await uploadAsset(await actor(req,['owner'],true),req),201));
export const GET=handler(async req=>publicAsset(null,new URL(req.url).searchParams.get('id'),await actor(req,['owner','staff'])));
