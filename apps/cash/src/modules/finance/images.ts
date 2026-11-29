import { createHash } from "node:crypto";
import sharp from "sharp";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3ServiceException,
  type S3Client,
} from "@aws-sdk/client-s3";
import { config } from "@/shared/config";
import { Fault, missing } from "@/shared/errors";
import { storageClient } from "@/shared/storage";
import { scan } from "./scan";

export const receiptLimit = 5 * 1024 * 1024;
export const fileDigest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const invalid = () =>
  new Fault(
    415,
    "Pilih gambar JPEG atau PNG yang valid, maksimal 5 MiB dan 12 megapiksel.",
  );
export function checkEnvelope(bytes: Buffer, mime: string) {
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
export async function scanImage(bytes: Buffer) {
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
}
async function verifiedObject(
  client: S3Client,
  key: string,
  expected: { bytes: number; digest: string },
) {
  const obj = await client.send(
    new GetObjectCommand({
      Bucket: config().STORAGE_BUCKET,
      Key: key,
    }),
  );
  if (!obj.Body || obj.ContentLength !== expected.bytes) throw missing();
  const bytes = Buffer.from(await obj.Body.transformToByteArray());
  if (fileDigest(bytes) !== expected.digest) throw missing();
  return bytes;
}

export async function storeImage(key: string, bytes: Buffer) {
  const s3 = storageClient();
  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: config().STORAGE_BUCKET,
        Key: key,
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
    // A prior write is replayable only if it contains the reserved evidence.
    await verifiedObject(s3, key, {
      bytes: bytes.length,
      digest: fileDigest(bytes),
    });
  } finally {
    s3.destroy();
  }
}
export async function downloadImage(
  key: string,
  r: { bytes: number; digest: string },
) {
  const client = storageClient();
  try {
    const bytes = await verifiedObject(client, key, r);
    await scan(bytes);
    // Downloads expose a metadata-free raster. Original evidence stays private.
    const safe = await sharp(bytes, {
      limitInputPixels: 12000000,
      failOn: "warning",
    })
      .rotate()
      .jpeg()
      .toBuffer();
    return safe;
  } finally {
    client.destroy();
  }
}
