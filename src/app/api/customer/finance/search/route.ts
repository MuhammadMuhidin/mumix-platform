import { mutation } from "@/shared/http";
import { listInput } from "@/modules/finance/input";
import { listFinance } from "@/modules/finance/queries";
export const POST = mutation(listInput, ({ token }, input) => listFinance(token, input));
