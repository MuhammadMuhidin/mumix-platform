import { createHash } from "node:crypto";
import type { Tx } from "@/shared/db";
import type { TenantContext } from "@/modules/auth/guards";
import { conflict, missing } from "@/shared/errors";

export function auditContext(tx: Tx, ctx: TenantContext, requestId: string) {
  return tx.$queryRaw`SELECT set_config('cash.actor',${ctx.userId},true), set_config('cash.request',${requestId},true)`;
}
export type Result = {
  id: string;
  generated?: number;
  paymentIds?: string[];
  proofToken?: string;
  uploadPath?: string;
};
export function one(rows: { id: string }[]): Result {
  if (!rows[0]) throw missing();
  return { id: rows[0].id };
}
export function fingerprint(input: Record<string, unknown>) {
  return createHash("sha256")
    .update(JSON.stringify(input, Object.keys(input).sort()))
    .digest("hex");
}
export async function reserveRequest(
  tx: Tx,
  tenant: string,
  operation: string,
  key: string,
  hash: string,
) {
  const inserted =
    await tx.$executeRaw`INSERT INTO finance_requests(tenant_id,operation,key,fingerprint,result)
    VALUES(${tenant}::uuid,${operation},${key}::uuid,${hash},'{}'::jsonb)
    ON CONFLICT (tenant_id,operation,key) DO NOTHING`;
  if (inserted === 1) return null;
  const prior = await tx.finance_requests.findUniqueOrThrow({
    where: { tenant_id_operation_key: { tenant_id: tenant, operation, key } },
  });
  if (prior.fingerprint !== hash) throw conflict();
  return prior.result as Result;
}
