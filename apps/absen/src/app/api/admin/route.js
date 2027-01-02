import {actionRoute,handler,raw,reply} from '../../../server/http.mjs';
import {savePlan,createCustomer,grantSubscription,manageCustomer,sendCustomerRecovery,changeCustomerEmail,changeSignupSetting,overview} from '../../../server/admin.mjs';
export const dynamic='force-dynamic';
export const POST=actionRoute({savePlan,createCustomer,grantSubscription,manageCustomer,sendCustomerRecovery,changeCustomerEmail,changeSignupSetting},'admin');
export const GET=handler(async req=>reply(await overview(raw(req,'admin'),{q:req.nextUrl.searchParams.get('q')??'',page:Number(req.nextUrl.searchParams.get('page')??1)})));
