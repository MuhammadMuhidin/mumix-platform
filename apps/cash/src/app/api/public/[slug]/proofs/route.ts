import { boundedBody, endpoint, verifyOrigin } from "@/shared/http";
import { clientAddress, limit } from "@/shared/rate-limit";
import { receiptLimit } from "@/modules/finance/images";
import { submitProof, verifyInvitation } from "@/modules/finance/proofs";

export const POST = endpoint(async ({ req, requestId }) => {
  verifyOrigin(req);
  const slug = req.nextUrl.pathname.split("/").at(-2) ?? "";
  const secret = req.headers.get("x-proof-token") ?? "";
  await limit("public", "proof-ip", clientAddress(req.headers), 30, 60);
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
