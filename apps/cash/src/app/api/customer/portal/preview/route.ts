import { mutation } from "@/shared/http";
import { previewPortal } from "@/modules/transparency/service";
import { visibilityInput } from "@/modules/tenant/service";

export const POST = mutation(visibilityInput, ({ token }, input) =>
  previewPortal(token, input),
);
