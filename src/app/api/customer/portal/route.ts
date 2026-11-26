import { endpoint, mutation } from "@/shared/http";
import { changePortal, dashboard, portalInput } from "@/modules/tenant/service";
export const GET = endpoint(({ token }) => dashboard(token));
export const POST = mutation(portalInput, ({ token, requestId }, input) =>
  changePortal(token, input, requestId),
);
