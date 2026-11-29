import { mutation } from "@/shared/http";
import { accountInput, changeAccount } from "@/modules/customer-admin/service";
export const POST = mutation(accountInput, ({ token, requestId }, input) =>
  changeAccount(token, input, requestId),
);
