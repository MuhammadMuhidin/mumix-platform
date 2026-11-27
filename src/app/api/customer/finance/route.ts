import { endpoint, mutation } from "@/shared/http";
import { financeInput } from "@/modules/finance/input";
import { changeFinance } from "@/modules/finance/service";
import { listFinance } from "@/modules/finance/queries";
export const GET = endpoint(({ token, req }) =>
  listFinance(token, Object.fromEntries(req.nextUrl.searchParams)),
);
export const POST = mutation(financeInput, ({ token, requestId }, input) =>
  changeFinance(token, input, requestId),
);
