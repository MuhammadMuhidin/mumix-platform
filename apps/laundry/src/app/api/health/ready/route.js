import {runtimeRoleReady} from '../../../../server/db.mjs';
import {reply} from '../../../../server/http.mjs';
export const dynamic='force-dynamic';
export async function GET(){
 try{
  if(await runtimeRoleReady())return reply({ok:true});
 }catch{
  // Do not expose connection details through the unauthenticated probe.
 }
 return reply({ok:false},503);
}
