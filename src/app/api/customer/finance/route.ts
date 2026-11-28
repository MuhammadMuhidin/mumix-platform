import { endpoint, mutation } from "@/shared/http";
import { Fault } from "@/shared/errors";
import { financeInput } from "@/modules/finance/input";
import { changeFinance } from "@/modules/finance/service";
import { listFinance } from "@/modules/finance/queries";
export const GET = endpoint(({ token, req }) => {
  if (req.nextUrl.searchParams.has("q")) throw new Fault(400, "Gunakan pencarian privat melalui POST.");
  return listFinance(token, Object.fromEntries(req.nextUrl.searchParams));
});
export const POST = mutation(financeInput, ({ token, requestId, req }, input) =>
  changeFinance(token, input, requestId, req.headers.get("X-Cash-Finance-Scope") ?? undefined),
);
