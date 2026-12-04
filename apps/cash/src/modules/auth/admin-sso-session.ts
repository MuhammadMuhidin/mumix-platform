import {db} from "@/shared/db";
import {randomUUID} from "node:crypto";
import {platformEvent} from "@/modules/audit/service";
import {digest,opaque} from "./secrets";
import {ssoRequired,type VerifiedIdentity} from "./admin-sso.mjs";
export async function issueAdminSession(identity:VerifiedIdentity){
 if(!ssoRequired())throw Error("SSO unavailable");
 return db("control").$transaction(async tx=>{
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${identity.sid},0))::text`;
  const [a]=await tx.$queryRaw<{id:string}[]>`SELECT a.id FROM accounts a JOIN admin_sso_bindings b ON b.account_id=a.id WHERE b.issuer=${identity.issuer} AND b.subject=${identity.subject} AND a.role='ADMIN' AND NOT EXISTS(SELECT 1 FROM tenants t WHERE t.owner_id=a.id) AND a.status='ACTIVE' AND NOT a.must_change_password FOR UPDATE OF a`;
  const [revoked]=await tx.$queryRaw<{revoked:boolean}[]>`SELECT EXISTS(SELECT 1 FROM admin_sso_revocations WHERE sid=${identity.sid} AND expires_at>now()) AS revoked`;
  if(!a||!revoked||revoked.revoked)throw Error("Admin denied");
  const raw=opaque();
  await tx.$executeRaw`INSERT INTO sessions(token_hash,user_id,expires_at,sso_sid,sso_issuer,sso_subject) VALUES(${digest(raw)},${a.id}::uuid,now()+interval '5 minutes',${identity.sid},${identity.issuer},${identity.subject})`;
  await platformEvent(tx,a.id,"ADMIN_SSO_LOGIN",a.id,randomUUID());
  return raw;
 });
}
export async function revokeAdminSession(sid:string){
 return db("control").$transaction(async tx=>{
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${sid},0))::text`;
  await tx.$executeRaw`DELETE FROM admin_sso_revocations WHERE expires_at<=now()`;
  await tx.$executeRaw`INSERT INTO admin_sso_revocations(sid,expires_at) VALUES(${sid},now()+interval '8 hours') ON CONFLICT(sid) DO UPDATE SET expires_at=EXCLUDED.expires_at`;
  await tx.$executeRaw`UPDATE sessions SET revoked_at=clock_timestamp() WHERE revoked_at IS NULL AND sso_sid=${sid}`;
 });
}
