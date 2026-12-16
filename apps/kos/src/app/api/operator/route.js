import {actionRoute,handler,raw,reply} from '../../../server/http.mjs';
import {saveRoom,saveOccupant,createLease,endLease,generateRent,reviewFinalPeriod,addCharge,receiveRent,recordDeposit,recordComplaint} from '../../../server/service.mjs';
import {readModel,profile} from '../../../server/read.mjs';
export const dynamic='force-dynamic';
export const POST=actionRoute({saveRoom,saveOccupant,createLease,endLease,generateRent,reviewFinalPeriod,addCharge,receiveRent,recordDeposit,recordComplaint});
export const GET=handler(async req=>{const view=req.nextUrl.searchParams.get('view');return reply(view?await readModel(raw(req),{view,page:Number(req.nextUrl.searchParams.get('page')??1)}):await profile(raw(req)));});
