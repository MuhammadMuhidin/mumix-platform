import type { NextConfig } from "next";
import { privateHeaders, assetHeaders } from "./src/seo/headers.mjs";
const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      ...privateHeaders,
      ...assetHeaders,
    ];
  },
  output: "standalone",
  serverExternalPackages: ["argon2", "pg", "@prisma/adapter-pg", "pdfkit", "nodemailer"],
  outputFileTracingIncludes: Object.fromEntries(["/api/**/export", "/api/**/receipt"].map(route => [route, [
      // Webpack loads the CommonJS entry while the file tracer follows PDFKit's ESM export.
      "./node_modules/pdfkit/js/**/*",
      "./node_modules/{fontkit,fflate,linebreak,png-js,brotli,unicode-properties,unicode-trie,restructure,base64-js,dfa}/**/*",
      "./node_modules/@noble/{ciphers,hashes}/**/*",
      "./node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff",
      "./node_modules/@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff",
    ]])),
  experimental: { cpus: 2, authInterrupts: true },
};
export default config;
