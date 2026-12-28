import { NextResponse, type NextRequest } from "next/server";
import { site } from "./seo/site.mjs";
import { legacyHostRedirect } from "./seo/legacy-host.mjs";

export function proxy(request: NextRequest) {
  const target = legacyHostRedirect(
    request.url,
    request.headers.get("host") ?? request.headers.get("x-forwarded-host") ?? "",
    site.baseUrl,
    ["order.mumix.biz.id", "www.order.mumix.biz.id"],
  );
  return target
    ? NextResponse.redirect(target, 308)
    : NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
