import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  output: "standalone",
  serverExternalPackages: ["argon2", "pg", "@prisma/adapter-pg"],
  experimental: { cpus: 2, authInterrupts: true },
};
export default config;
