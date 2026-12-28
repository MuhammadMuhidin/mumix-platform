const privateSources = [
  "/login",
  "/login/:path*",
  "/dashboard",
  "/dashboard/:path*",
  "/admin",
  "/admin/:path*",
  "/change-password",
  "/change-password/:path*",
  "/receipt/:path*",
  "/:slug/t/:token*",
  "/api/:path*",
];

export const privateHeaders = privateSources.map((source) => ({
  source,
  headers: [
    { key: "X-Robots-Tag", value: "noindex, nofollow" },
    { key: "Cache-Control", value: "private, no-store" },
  ],
}));

export const assetHeaders = [
  { source: '/favicon.ico', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }] },
  { source: '/apple-touch-icon.png', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }] },
  { source: '/icons/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }] },
  { source: '/og/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }] },
  { source: '/manifest.webmanifest', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }] },
];
