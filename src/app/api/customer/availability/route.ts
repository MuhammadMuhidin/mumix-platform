import { endpoint } from "@/shared/http";
import { canonicalSlug, availability } from "@/modules/tenant/service";
export const GET = endpoint(({ req, token }) =>
  availability(
    token,
    canonicalSlug.parse(req.nextUrl.searchParams.get("slug")),
  ),
);
