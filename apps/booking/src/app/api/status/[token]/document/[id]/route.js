import {limit} from '../../../../../../server/rate.mjs';
import {handler} from '../../../../../../server/http.mjs';
import {receipt} from '../../../../../../server/report.mjs';
import {exportResponse} from '../../../../../../server/export.mjs';
export const GET=handler(async(req,{params})=>{const {token,id}=await params;await limit(req,'document',token,{global:500,perIp:100,perSubject:30});return exportResponse(await receipt(token,id),'pdf');});
