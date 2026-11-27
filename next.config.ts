import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  output: "standalone",
  serverExternalPackages: ["argon2", "pg", "@prisma/adapter-pg", "pdfkit"],
  outputFileTracingIncludes: {
    "/api/**/export": [
      // Webpack loads the CommonJS entry while the file tracer follows PDFKit's ESM export.
      "./node_modules/pdfkit/js/**/*",
      "./node_modules/{fontkit,fflate,linebreak,png-js,brotli,unicode-properties,unicode-trie,restructure,base64-js,dfa}/**/*",
      "./node_modules/@noble/{ciphers,hashes}/**/*",
      "./node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff",
    ],
  },
  experimental: { cpus: 2, authInterrupts: true },
};
export default config;
