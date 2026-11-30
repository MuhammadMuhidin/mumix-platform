import {handler} from '../../../../../server/http.mjs';
import {privateQris} from '../../../../../server/assets.mjs';
export const GET=handler(async(req,{params})=>privateQris((await params).token));
