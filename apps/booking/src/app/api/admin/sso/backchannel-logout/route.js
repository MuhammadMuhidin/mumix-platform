import {logoutClaims} from '../../../../../server/admin-sso.mjs';
import {revokeAdminSession} from '../../../../../server/admin-sso-session.mjs';
import {reply} from '../../../../../server/http.mjs';
export const dynamic='force-dynamic';
export async function POST(req){
 if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')||!req.body)return reply({error:'Invalid logout'},400);
 try{const reader=req.body.getReader();let bytes=0;const chunks=[];try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>32768){await reader.cancel();throw Error('Too large');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 const params=new URLSearchParams(Buffer.concat(chunks).toString());if(params.getAll('logout_token').length!==1)throw Error('Invalid logout');await revokeAdminSession(await logoutClaims(params.get('logout_token')));return reply({ok:true});}catch{return reply({error:'Invalid logout'},400);}
}
