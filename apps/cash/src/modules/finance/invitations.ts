import { createHmac, randomUUID } from "node:crypto";
import { digest } from "@/modules/auth/secrets";
import { config } from "@/shared/config";
import type { Tx } from "@/shared/db";
import { conflict, missing } from "@/shared/errors";

export function invitationSecret(id: string) {
  return createHmac("sha256", config().RATE_KEY)
    .update("invoice-proof:v1:" + id)
    .digest("hex");
}
export async function invoiceInvitation(
  tx: Tx,
  tenant: string,
  invoiceId: string,
  issue: boolean,
) {
  const invoice = await tx.invoices.findFirst({
    where: { tenant_id: tenant, id: invoiceId },
    select: { paid_by: true, voided_at: true },
  });
  if (!invoice) throw missing();
  if (issue) {
    if (invoice.paid_by || invoice.voided_at) throw conflict();
    const portal = await tx.profile.findUnique({
      where: { tenant_id: tenant },
      select: { status: true, allow_proofs: true, self_service_proofs: true },
    });
    if (portal?.status !== "PUBLISHED" || portal.allow_proofs === false || portal.self_service_proofs)
      throw conflict();
  }
  await tx.$executeRaw`UPDATE proof_tokens SET revoked_at=clock_timestamp()
    WHERE tenant_id=${tenant}::uuid AND invoice_id=${invoiceId}::uuid AND revoked_at IS NULL`;
  if (!issue) return { id: invoiceId };
  const id = randomUUID();
  await tx.proof_tokens.create({
    data: {
      tenant_id: tenant,
      id,
      invoice_id: invoiceId,
      token_hash: digest(invitationSecret(id)),
    },
    select: { id: true },
  });
  const slug = await tx.slug.findFirstOrThrow({
    where: { tenant_id: tenant, retired: false },
    select: { slug: true },
  });
  return { id, uploadPath: "/member/" + slug.slug + "/bukti" };
}
