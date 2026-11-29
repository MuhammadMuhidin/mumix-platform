import { mutation } from "@/shared/http";
import { clientAddress, limit } from "@/shared/rate-limit";
import { memberInvoices, memberQuery } from "@/modules/transparency/members";
export const POST = mutation(memberQuery, async ({ req }, input) => {
  await limit("public","member-directory",clientAddress(req.headers),60,60);
  return memberInvoices(req.nextUrl.pathname.split("/").at(-2) ?? "",input);
});
