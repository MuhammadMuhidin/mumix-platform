import {handler} from '../../../../../../server/http.mjs';
import {receipt} from '../../../../../../server/report.mjs';
import {exportResponse} from '../../../../../../server/export.mjs';
export const GET=handler(async(req,{params})=>{const {token,id}=await params;return exportResponse(await receipt(token,id),'pdf');});
