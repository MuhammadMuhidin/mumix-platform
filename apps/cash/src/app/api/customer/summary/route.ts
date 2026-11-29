import { endpoint } from "@/shared/http";
import { cashSummary } from "@/modules/finance/queries";
export const GET = endpoint(({ token }) => cashSummary(token));
