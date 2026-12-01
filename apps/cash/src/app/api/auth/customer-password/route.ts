import { z } from "zod";
import { mutation } from "@/shared/http";
import { changeCustomerPassword } from "@/modules/auth/service";
import { sessionResponse } from "@/modules/auth/response";
const password = z.string().min(15).max(256);
export const POST = mutation(z.strictObject({current:z.string().min(1).max(256),password,confirmation:password}).refine(i=>i.password===i.confirmation),async ({token,requestId},i)=>{
  return sessionResponse("CUSTOMER",await changeCustomerPassword(token,i.current,i.password,requestId));
});
