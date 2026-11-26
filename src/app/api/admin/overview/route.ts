import { z } from "zod";
import { endpoint } from "@/shared/http";
import { adminOverview } from "@/modules/customer-admin/service";
export const GET = endpoint(({ req, token }) =>
  adminOverview(
    token,
    z.coerce
      .number()
      .int()
      .min(1)
      .max(100000)
      .parse(req.nextUrl.searchParams.get("page") ?? 1),
  ),
);
