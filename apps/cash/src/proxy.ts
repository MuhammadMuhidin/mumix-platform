import { NextRequest, NextResponse } from "next/server";
import { site } from "./seo/site.mjs";
import { legacyHostRedirect } from "./seo/legacy-host.mjs";
export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const redirect = legacyHostRedirect(
    req.url,
    req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "",
    site.baseUrl,
    ["cash.mumix.biz.id", "www.cash.mumix.biz.id"],
  );
  if (redirect) return NextResponse.redirect(redirect, 308);
  if (
    (path.startsWith("/member/") || path.startsWith("/api/public/")) &&
    path.includes("%")
  )
    return new NextResponse("Tidak tersedia.", {
      status: 404,
      headers: {
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'nonce-" +
      nonce +
      "' 'strict-dynamic'" +
      (dev ? " 'unsafe-eval'" : ""),
    "style-src 'self' " + (dev ? "'unsafe-inline'" : "'nonce-" + nonce + "'"),
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'" + (dev ? " ws: wss:" : ""),
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'self'",
  ].join("; ");
  const headers = new Headers(req.headers);
  headers.set("Content-Security-Policy", policy);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", policy);
  const privatePath = [
    "/login",
    "/register",
    "/dashboard",
    "/admin",
    "/member",
    "/portal",
    "/api",
  ].some((prefix) => path === prefix || path.startsWith(prefix + "/"));
  if (privatePath) {
    res.headers.set("Cache-Control", "private, no-store");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return res;
}
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons/|og/|apple-touch-icon.png|manifest.webmanifest|robots.txt|sitemap.xml).*)",
  ],
};
