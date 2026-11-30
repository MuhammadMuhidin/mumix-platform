import {tx,tenantLock,HttpError} from './db.mjs';
import {access} from '../domain/state.mjs';
export function assertAccess(t,action){if(!access({suspension:t.suspension,expiresAt:t.expires_at?.toISOString?.()??t.expires_at,publication:t.publication},action,Date.now()))throw new HttpError(403,'Akses usaha dibatasi');}
export async function tenantWrite(a,action,roles,fn){
 if(!a.tenant_id||!roles.includes(a.role))throw new HttpError(403,'Akses ditolak');
 return tx(async c=>{const t=await tenantLock(c,a.tenant_id);const valid=await c.query('SELECT 1 FROM accounts WHERE tenant_id=$1 AND id=$2 AND role=$3 AND active',[t.id,a.id,a.role]);if(!valid.rowCount)throw new HttpError(403,'Akses ditolak');assertAccess(t,action);return fn(c,t);});
}
