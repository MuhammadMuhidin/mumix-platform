import { endpoint } from "@/shared/http";
import { reconcilePayments } from "@/modules/finance/reconciliation";

export const GET = endpoint(({ token }) => reconcilePayments(token));
