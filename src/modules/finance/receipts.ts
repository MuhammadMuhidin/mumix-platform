import { createHash } from "node:crypto";
import sharp from "sharp";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { customerTask } from "@/modules/auth/guards";
import { config } from "@/shared/config";
import { conflict, Fault, missing } from "@/shared/errors";
import { storageClient } from "@/shared/storage";
import { auditContext } from "./transaction";
import { financeRead } from "./service";
import { scan } from "./scan";

export const receiptLimit = 5 * 1024 * 1024;
const hash = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const invalid = () =>
  new Fault(
    415,
    "Pilih gambar JPEG atau PNG yang valid, maksimal 5 MiB dan 12 megapiksel.",
  );
function checkEnvelope(bytes: Buffer, mime: string) {
  if (!bytes.length || bytes.length > receiptLimit) throw invalid();
  const png =
    mime === "image/png" &&
    bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
    bytes.subarray(-12).equals(Buffer.from("0000000049454e44ae426082", "hex"));
  const jpeg =
    mime === "image/jpeg" &&
    bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex")) &&
    bytes.subarray(-2).equals(Buffer.from("ffd9", "hex"));
  if (!png && !jpeg) throw invalid();
}
export async function attachReceipt(
  token: string | undefined,
  entryId: string,
  requestId: string,
  mime: string,
  bytes: Buffer,
) {
  checkEnvelope(bytes, mime);
  const digest = hash(bytes);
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
  await scan(bytes);
  try {
    // Force a complete decode with a pixel ceiling before retaining the original.
    await sharp(bytes, {
      limitInputPixels: 12000000,
      failOn: "warning",
    }).stats();
  } catch {
    throw invalid();
  }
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
  const s3 = storageClient();
  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: config().STORAGE_BUCKET,
        Key: record.tenant_id + "/receipts/" + record.id,
        Body: bytes,
        ContentType: "application/octet-stream",
        IfNoneMatch: "*",
      }),
    );
  } catch (e) {
    if (!(
      e instanceof S3ServiceException && e.$metadata.httpStatusCode === 412
    ))
      throw e;
  } finally {
    s3.destroy();
  }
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
  const client = storageClient();
  try {
    const obj = await client.send(
      new GetObjectCommand({
        Bucket: config().STORAGE_BUCKET,
        Key: r.tenant_id + "/receipts/" + id,
      }),
    );
    if (!obj.Body || obj.ContentLength !== r.bytes) throw missing();
    const bytes = Buffer.from(await obj.Body.transformToByteArray());
    if (hash(bytes) !== r.digest) throw missing();
    await scan(bytes);
    // Downloads expose a metadata-free raster. Original evidence stays private.
    const safe = await sharp(bytes, {
      limitInputPixels: 12000000,
      failOn: "warning",
    })
      .rotate()
      .jpeg()
      .toBuffer();
    await authorize();
    return safe;
  } finally {
    client.destroy();
  }
}
