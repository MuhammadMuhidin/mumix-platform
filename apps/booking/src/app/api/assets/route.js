import {actor,handler,reply} from '../../../server/http.mjs';
import {uploadAsset,publicAsset,ownerAsset} from '../../../server/assets.mjs';
export const POST=handler(async req=>reply(await uploadAsset(await actor(req,['owner'],true),req),201));
export const GET=handler(async req=>{const url=new URL(req.url);if(url.searchParams.get('owner')==='1')return ownerAsset(await actor(req,['owner']),url.searchParams.get('id'));return publicAsset(null,url.searchParams.get('id'),await actor(req,['owner','staff']));});
