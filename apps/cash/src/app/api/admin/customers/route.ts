import { mutation } from "@/shared/http";
import {
  createCustomerInput,
  createCustomer,
} from "@/modules/customer-admin/service";
export const POST = mutation(
  createCustomerInput,
  ({ token, requestId }, input) => createCustomer(token, input, requestId),
);
