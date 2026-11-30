import {tx,tenantLock,HttpError} from './db.mjs';
import {access} from '../domain/state.mjs';
export function assertAccess(t,action){if(!access({suspension:t.suspension,expiresAt:t.expires_at?.toISOString?.()??t.expires_at,publication:t.publication},action,Date.now()))throw new HttpError(403,'Akses usaha dibatasi');}
export async function tenantWrite(a,action,roles,fn){
 if(!a.tenant_id||!roles.includes(a.role))throw new HttpError(403,'Akses ditolak');
 return tx(async c=>{const t=await tenantLock(c,a.tenant_id);const valid=await c.query('SELECT 1 FROM accounts a JOIN sessions s ON s.account_id=a.id WHERE a.tenant_id=$1 AND a.id=$2 AND a.role=$3 AND a.active AND s.token_hash=$4 AND s.expires_at>now()',[t.id,a.id,a.role,a.sessionHash]);if(!valid.rowCount)throw new HttpError(403,'Akses ditolak');assertAccess(t,action);return fn(c,t);});
}
