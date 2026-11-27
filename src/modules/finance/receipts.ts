import { customerTask } from "@/modules/auth/guards";
import { conflict, missing } from "@/shared/errors";
import { auditContext } from "./transaction";
import { financeRead } from "./service";
import {
  checkEnvelope,
  fileDigest,
  scanImage,
  storeImage,
  downloadImage,
} from "./images";
export { receiptLimit } from "./images";
export async function attachReceipt(
  token: string | undefined,
  entryId: string,
  requestId: string,
  mime: string,
  bytes: Buffer,
) {
  checkEnvelope(bytes, mime);
  const digest = fileDigest(bytes);
  // Reserve a durable, tenant-scoped key before any external write. Retrying the
  // same bytes recovers from an interruption between PutObject and finalization.
  const existing = await customerTask(token, true, async (tx, ctx) => {
    if (
      !(await tx.ledger_entries.findFirst({
        where: { tenant_id: ctx.tenantId, id: entryId },
        select: { id: true },
      }))
    )
      throw missing();
    const prior = await tx.receipts.findUnique({
      where: {
        tenant_id_entry_id: { tenant_id: ctx.tenantId, entry_id: entryId },
      },
    });
    if (prior && (prior.digest !== digest || prior.mime !== mime))
      throw conflict();
    return prior;
  });
  if (existing?.stored) return { id: existing.id };
  await scanImage(bytes);
  const record = await customerTask(token, true, async (tx, ctx) => {
    await auditContext(tx, ctx, requestId);
    const where = {
      tenant_id_entry_id: { tenant_id: ctx.tenantId, entry_id: entryId },
    };
    const prior = await tx.receipts.findUnique({ where });
    if (prior && (prior.digest !== digest || prior.mime !== mime))
      throw conflict();
    return (
      prior ??
      tx.receipts.create({
        data: {
          tenant_id: ctx.tenantId,
          entry_id: entryId,
          mime,
          digest,
          bytes: bytes.length,
        },
      })
    );
  });
  await storeImage(record.tenant_id + "/receipts/" + record.id, bytes);
  return customerTask(token, true, async (tx, ctx) => {
    await auditContext(tx, ctx, requestId);
    await tx.receipts.updateMany({
      where: { id: record.id, tenant_id: ctx.tenantId, stored: false },
      data: { stored: true },
    });
    return { id: record.id };
  });
}
export async function readReceipt(token: string | undefined, id: string) {
  const authorize = () =>
    financeRead(token, async (tx, ctx) => {
      const row = await tx.receipts.findFirst({
        where: { tenant_id: ctx.tenantId, id, stored: true },
      });
      if (!row) throw missing();
      return row;
    });
  const r = await authorize();
  const safe = await downloadImage(r.tenant_id + "/receipts/" + id, r);
  await authorize();
  return safe;
}
