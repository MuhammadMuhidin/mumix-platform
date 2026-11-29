import { mutation } from "@/shared/http";
import { planInput, savePlan } from "@/modules/subscription/service";
export const POST = mutation(planInput, ({ token, requestId }, input) =>
  savePlan(token, input, requestId),
);
