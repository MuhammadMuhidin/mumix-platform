import { publicPaths, site } from "../seo/site.mjs";

export default function sitemap() {
  return publicPaths.map((path) => ({ url: new URL(path, site.baseUrl).href }));
}
