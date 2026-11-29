import { Fault } from "@/shared/errors";
import { boundedBody, endpoint, verifyOrigin } from "@/shared/http";
import { clientAddress, limit } from "@/shared/rate-limit";
import { receiptLimit } from "@/modules/finance/images";
import { submitProof, verifyInvitation, submitSelfProof, proofSelection } from "@/modules/finance/proofs";

export const POST = endpoint(async ({ req, requestId }) => {
  verifyOrigin(req);
  const slug = req.nextUrl.pathname.split("/").at(-2) ?? "";
  const secret = req.headers.get("x-proof-token") ?? "";
  await limit("public", "proof-ip", clientAddress(req.headers), 30, 60);
  if (req.headers.has("x-proof-invoices")) {
    let code: string;
    try { code = decodeURIComponent(req.headers.get("x-member-code") ?? ""); } catch { throw new Fault(400, "Kode anggota tidak valid."); }
    const selection = proofSelection.parse({
      invoiceIds: (req.headers.get("x-proof-invoices") ?? "").split(","),
      code,
      month: req.headers.get("x-proof-month"),
    });
    await limit("public", "self-proof-tenant", slug, 60, 600);
    await limit("public", "self-proof-member", slug + ":" + selection.code, 6, 600);
    return submitSelfProof(slug, selection, req.headers.get("content-type") ?? "", await boundedBody(req, receiptLimit), requestId);
  }
  await verifyInvitation(slug, secret);
  await limit("public", "proof-token", secret, 6, 600);
  return submitProof(
    slug,
    secret,
    req.headers.get("content-type") ?? "",
    await boundedBody(req, receiptLimit),
    requestId,
  );
});
