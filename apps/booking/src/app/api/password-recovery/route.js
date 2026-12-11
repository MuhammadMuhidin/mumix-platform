import {checkOrigin} from '../../../server/auth.mjs';
import {handler,json,reply} from '../../../server/http.mjs';
import {clientKey} from '../../../server/rate.mjs';
import {passwordRecovery} from '../../../server/recovery.mjs';
import {validPassword} from '../../../shared/password-email/recovery.mjs';

export const POST=handler(async req=>{
 checkOrigin(req);
 const input=await json(req);
 if(!input||typeof input!=='object')return reply({error:'Data tidak valid'},400);
 const ip=clientKey(req);
 if(input.operation==='confirm-email'){
  const status=await passwordRecovery.confirmEmailChange(input.token,ip);
  return reply({status},{changed:200,setup_required:200,invalid:400,expired:410,conflict:409,rate_limited:429}[status]);
 }
 if(typeof input.email==='string'){
  await passwordRecovery.request(input.email,ip);
  return reply({ok:true});
 }
 if(typeof input.token!=='string'||!validPassword(input.password)||input.password!==input.confirmation)
  return reply({error:'Data tidak valid'},400);
 const status=await passwordRecovery.consume(input.token,input.password,ip);
 // Recovery revokes only the token owner's sessions in the database.
 return reply({status},status==='changed'?200:status==='rate_limited'?429:400);
});
