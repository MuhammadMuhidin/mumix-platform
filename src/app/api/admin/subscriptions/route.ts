import { mutation } from "@/shared/http";
import { grantInput, changeSubscription } from "@/modules/subscription/service";
export const POST = mutation(grantInput, ({ token, requestId }, input) =>
  changeSubscription(token, input, requestId),
);
