import {saveProfile} from '../../../server/profile.mjs';
import {actionRoute,handler,raw,reply} from '../../../server/http.mjs';
import {privateLink,saveService,saveCustomer,createOrder,changeStatus,receivePayment,recordComplaint} from '../../../server/service.mjs';
import {readModel,profile} from '../../../server/read.mjs';
import {inviteOperator,manageOperator,resendOperatorSetup} from '../../../server/operators.mjs';
export const dynamic='force-dynamic';
export const POST=actionRoute({saveProfile,privateLink,inviteOperator,manageOperator,resendOperatorSetup,saveService,saveCustomer,createOrder,changeStatus,receivePayment,recordComplaint});
export const GET=handler(async req=>{const view=req.nextUrl.searchParams.get('view');return reply(view?await readModel(raw(req),{view,page:Number(req.nextUrl.searchParams.get('page')??1)}):await profile(raw(req)));});
