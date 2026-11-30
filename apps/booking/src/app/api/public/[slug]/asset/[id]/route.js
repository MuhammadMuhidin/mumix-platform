import {handler} from '../../../../../../server/http.mjs';
import {publicAsset} from '../../../../../../server/assets.mjs';
export const GET=handler(async(req,{params})=>{const {slug,id}=await params;return publicAsset(slug,id);});
