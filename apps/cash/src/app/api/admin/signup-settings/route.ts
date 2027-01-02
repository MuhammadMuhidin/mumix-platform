import { z } from "zod";
import { changeSignupSetting } from "@/modules/customer-admin/signup-settings";
import { mutation } from "@/shared/http";

export const POST = mutation(
  z.strictObject({ enabled: z.boolean() }),
  ({ token, requestId }, { enabled }) => changeSignupSetting(token, enabled, requestId),
);
