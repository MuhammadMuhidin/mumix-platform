import { site } from "../seo/site.mjs";

export default function robots() {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }],
    sitemap: `${site.baseUrl}/sitemap.xml`,
  };
}
