import type { NextConfig } from "next";
import { privateHeaders, assetHeaders } from "./src/seo/headers.mjs";
const config: NextConfig = {
  poweredByHeader: false,
  output: "standalone",
  serverExternalPackages: ["argon2", "pg", "@prisma/adapter-pg", "nodemailer"],
  experimental: { cpus: 2 },
  async headers() {
    return [{source:"/:path*", headers:[
      {key:"X-Content-Type-Options",value:"nosniff"},
      {key:"Referrer-Policy",value:"no-referrer"},
      {key:"X-Frame-Options",value:"DENY"},
      {key:"Permissions-Policy",value:"camera=(), microphone=(), geolocation=()"},
    ]},{source:"/login/:path(lupa-kata-sandi|pengaturan-kata-sandi)",headers:[
      {key:"Cache-Control",value:"no-store"},
    ]}, ...privateHeaders, ...assetHeaders];
  },
};
export default config;
