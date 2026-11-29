import { mutation } from "@/shared/http";
import { clientAddress, limit } from "@/shared/rate-limit";
import { proofLookup, proofOptions } from "@/modules/finance/proofs";

export const POST = mutation(proofLookup, async ({ req }, input) => {
  const slug = req.nextUrl.pathname.split("/").at(-2) ?? "";
  await limit("public", "proof-options-ip", clientAddress(req.headers), 20, 60);
  await limit("public", "proof-options-member", slug + ":" + input.code, 12, 600);
  return { rows: await proofOptions(slug, input) };
});
