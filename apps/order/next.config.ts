import type { NextConfig } from "next";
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
      {key:"X-Robots-Tag",value:"noindex, nofollow"},
    ]},{source:"/login/:path(lupa-kata-sandi|pengaturan-kata-sandi)",headers:[
      {key:"Cache-Control",value:"no-store"},
    ]}];
  },
};
export default config;
