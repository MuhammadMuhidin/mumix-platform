import {runtimeRoleReady} from '../../../server/db.mjs';
import {reply} from '../../../server/http.mjs';
import {storageReady} from '../../../server/media.mjs';
export const dynamic='force-dynamic';
export async function GET(){
 try{
  if(!await runtimeRoleReady())throw Error('Database runtime privilege check failed');
  await storageReady();
  return reply({ok:true});
 }catch{return reply({ok:false},503);}
}
