import type { Tx } from "@/shared/db";
import type { TenantContext } from "@/modules/auth/guards";
export const platformEvent = (
  tx: Tx,
  actor_id: string,
  action: string,
  resource_id: string,
  request_id: string,
) =>
  tx.platformAudit.create({
    data: { actor_id, action, resource_id, request_id },
  });
export const tenantEvent = (
  tx: Tx,
  ctx: TenantContext,
  action: string,
  profile_id: string,
  request_id: string,
) =>
  tx.tenantAudit.create({
    data: {
      actor_id: ctx.userId,
      tenant_id: ctx.tenantId,
      action,
      profile_id,
      request_id,
    },
  });
