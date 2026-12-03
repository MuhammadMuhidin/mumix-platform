import {tx,HttpError,audit} from './db.mjs';
import {digest,token} from './auth.mjs';
import {ssoRequired} from './admin-sso.mjs';

export async function issueAdminSession(identity){
 if(!ssoRequired())throw new HttpError(403,'SSO tidak tersedia');
 return tx(async c=>{
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[identity.sid]);
  const a=(await c.query(`SELECT a.id FROM accounts a JOIN admin_sso_bindings b ON b.account_id=a.id WHERE b.issuer=$1 AND b.subject=$2 AND a.role='admin' AND a.tenant_id IS NULL AND a.active FOR UPDATE OF a`,[identity.issuer,identity.subject])).rows[0];
  if(!a||(await c.query('SELECT 1 FROM admin_sso_revocations WHERE sid=$1 AND expires_at>now()',[identity.sid])).rowCount)throw new HttpError(403,'Akses admin tidak tersedia');
  const raw=token();
  await c.query(`INSERT INTO sessions(token_hash,account_id,expires_at,sso_sid,sso_issuer,sso_subject) VALUES($1,$2,now()+interval '5 minutes',$3,$4,$5)`,[digest(raw),a.id,identity.sid,identity.issuer,identity.subject]);
  await audit(c,null,a.id,'ADMIN_SSO_LOGIN',a.id);
  return raw;
 });
}
export async function revokeAdminSession(sid){
 return tx(async c=>{
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[sid]);
  await c.query("DELETE FROM admin_sso_revocations WHERE expires_at<=now()");
  await c.query("INSERT INTO admin_sso_revocations(sid,expires_at) VALUES($1,now()+interval '8 hours') ON CONFLICT(sid) DO UPDATE SET expires_at=EXCLUDED.expires_at",[sid]);
  await c.query('DELETE FROM sessions WHERE sso_sid=$1',[sid]);
 });
}
