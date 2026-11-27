import { db } from "@/shared/db";
import { digest, tokenPattern } from "@/modules/auth/secrets";
import { canonicalSlug } from "@/modules/tenant/service";
import { missing } from "@/shared/errors";
import { financeRead } from "./service";
import {
  checkEnvelope,
  downloadImage,
  fileDigest,
  scanImage,
  storeImage,
} from "./images";

export async function verifyInvitation(slug: string, secret: string) {
  if (!canonicalSlug.safeParse(slug).success || !tokenPattern.test(secret))
    throw missing();
  const [row] = await db("public").$queryRaw<
    { ok: boolean }[]
  >`SELECT has_proof_invitation(${slug},${digest(secret)}) AS ok`;
  if (!row?.ok) throw missing();
}

export async function submitProof(
  slug: string,
  secret: string,
  mime: string,
  bytes: Buffer,
  requestId: string,
) {
  await verifyInvitation(slug, secret);
  checkEnvelope(bytes, mime);
  const hash = fileDigest(bytes);
  const record = async (finish: boolean) => {
    const [r] = await db("public").$queryRaw<
      { tenant_id: string; id: string; ready: boolean }[]
    >`
      SELECT tenant_id,id,ready FROM submit_proof(${slug},${digest(secret)},${hash},${mime},${bytes.length}::integer,${finish},${requestId}::uuid)`;
    if (!r) throw missing();
    return r;
  };
  // Quarantine in bounded memory until a clean scan and complete image decode.
  // The durable reservation binds a single file to the invitation across retries.
  await scanImage(bytes);
  const row = await record(false);
  if (!row.ready) {
    await storeImage(row.tenant_id + "/proofs/" + row.id, bytes);
    await record(true);
  }
  return { submitted: true };
}

export async function readProof(token: string | undefined, id: string) {
  const authorize = () =>
    financeRead(token, async (tx, ctx) => {
      const proof = await tx.payment_proofs.findFirst({
        where: { tenant_id: ctx.tenantId, id, ready: true },
        select: { tenant_id: true, bytes: true, digest: true },
      });
      if (!proof) throw missing();
      return proof;
    });
  const row = await authorize();
  const image = await downloadImage(row.tenant_id + "/proofs/" + id, row);
  await authorize();
  return image;
}
