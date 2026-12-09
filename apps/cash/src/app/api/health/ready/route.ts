import { config } from "@/shared/config";
import { db } from "@/shared/db";
import { storageClient } from "@/shared/storage";
import { GetObjectCommand, PutObjectCommand, S3ServiceException } from "@aws-sdk/client-s3";

async function storageReady() {
  const client = storageClient();
  const key = "_health/ready";
  const body = "cash-storage-ready-v1";
  const bucket = config().STORAGE_BUCKET;
  const options = { abortSignal: AbortSignal.timeout(3000) };
  try {
    // Conditional write probes permission without overwriting an existing marker.
    try {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, IfNoneMatch: "*" }), options);
    } catch (e) {
      if (!(e instanceof S3ServiceException && e.$metadata.httpStatusCode === 412)) throw e;
    }
    const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }), options);
    if (object.ContentLength !== body.length || await object.Body?.transformToString() !== body) throw Error("storage");
  } finally { client.destroy(); }
}
export async function GET() {
  try {
    const c = config();
    await Promise.all(
      (["control", "tenant", "public"] as const).map(async (boundary) => {
        const [role] = await db(boundary).$queryRaw<
          { safe: boolean }[]
        >`SELECT (rolname=${"cash_" + boundary} AND to_regclass('public.public_entries') IS NOT NULL
          AND to_regclass('public.proof_invoice_items') IS NOT NULL
          AND to_regclass('public.invoice_bookings') IS NOT NULL
          AND to_regprocedure('public.submit_self_proof(text,text,date,uuid[],text,text,integer,boolean,uuid)') IS NOT NULL
          AND EXISTS (SELECT FROM pg_catalog.pg_attribute WHERE attrelid=to_regclass('public.public_entries') AND attname='description' AND NOT attisdropped)
          AND EXISTS (SELECT FROM pg_catalog.pg_attribute WHERE attrelid=to_regclass('public.invoices')
            AND attname='voided_at' AND NOT attisdropped)
          AND EXISTS (SELECT FROM pg_catalog.pg_trigger WHERE tgrelid=to_regclass('public.receipts') AND tgname='receipt_reservation_guard' AND tgenabled<>'D') AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT pg_has_role(current_user,'cash_migrator','MEMBER')) AS safe FROM pg_roles WHERE rolname=current_user`;
        if (!role?.safe) throw Error();
      }),
    );
    const [ready] = await Promise.all([fetch(
      new URL("/minio/health/ready", c.STORAGE_ENDPOINT),
      { cache: "no-store", signal: AbortSignal.timeout(3000) },
    ), storageReady()]);
    if (!ready.ok) throw Error();
    return Response.json(
      { status: "ok" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
