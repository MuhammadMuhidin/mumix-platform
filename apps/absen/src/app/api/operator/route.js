import {saveProfile} from '../../../server/profile.mjs';
import {actionRoute,handler,raw,reply} from '../../../server/http.mjs';
import {saveSite,saveShift,assignShift,check,requestAbsence,requestCorrection,decide} from '../../../server/service.mjs';
import {readModel,profile} from '../../../server/read.mjs';
import {inviteOperator,manageOperator,resendOperatorSetup} from '../../../server/operators.mjs';
export const dynamic='force-dynamic';
export const POST=actionRoute({saveProfile,inviteOperator,manageOperator,resendOperatorSetup,saveSite,saveShift,assignShift,check,requestAbsence,requestCorrection,decide});
export const GET=handler(async req=>{const view=req.nextUrl.searchParams.get('view');return reply(view?await readModel(raw(req),{view,page:Number(req.nextUrl.searchParams.get('page')??1)}):await profile(raw(req)));});
