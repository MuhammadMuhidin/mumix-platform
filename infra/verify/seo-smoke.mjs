const defaultHosts = [
  "https://www.mumix.biz.id",
  "https://laundry.mumix.biz.id",
  "https://booking.mumix.biz.id",
  "https://resto.mumix.biz.id",
  "https://kos.mumix.biz.id",
  "https://kas.mumix.biz.id",
  "https://absen.mumix.biz.id",
];

const bases = process.argv.slice(2).length ? process.argv.slice(2) : defaultHosts;
const legacyHosts = {
  "resto.mumix.biz.id": "order.mumix.biz.id",
  "kas.mumix.biz.id": "cash.mumix.biz.id",
};
const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

async function get(url, init = {}) {
  const response = await fetch(url, { redirect: "manual", ...init });
  const body = await response.text();
  return { response, body };
}

for (const base of bases) {
  const origin = new URL(base).origin;
  const isHub = new URL(origin).hostname === "www.mumix.biz.id";
  const paths = isHub ? ["/"] : ["/", "/paket", "/faq"];
  const name = new URL(origin).hostname;

  for (const path of paths) {
    const url = new URL(path, origin).href;
    const { response, body } = await get(url);
    check(response.status === 200, `${name}${path}: status ${response.status}`);
    check(!(response.headers.get("x-robots-tag") ?? "").includes("noindex"), `${name}${path}: X-Robots-Tag noindex`);
    const canonical = body.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    check(canonical === url, `${name}${path}: canonical ${canonical ?? "missing"} !== ${url}`);
    check((body.match(/<meta name="robots" content="([^"]+)"/)?.[1] ?? "").includes("index"), `${name}${path}: meta robots does not allow indexing`);
    check((body.match(/<h1[\s>]/g) ?? []).length === 1, `${name}${path}: expected exactly one h1`);
    check(Boolean(body.match(/<meta name="description" content="[^"]+"/)), `${name}${path}: missing meta description`);
    for (const match of body.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      try {
        JSON.parse(match[1]);
      } catch {
        failures.push(`${name}${path}: invalid JSON-LD`);
      }
    }
  }

  for (const [path, type] of [
    ["/favicon.ico", "image/x-icon"],
    ["/icons/icon-48.png", "image/png"],
    ["/icons/icon-192.png", "image/png"],
    ["/icons/icon-512.png", "image/png"],
    ["/icons/icon-maskable-512.png", "image/png"],
    ["/apple-touch-icon.png", "image/png"],
    ["/manifest.webmanifest", "application/manifest+json"],
    ["/robots.txt", "text/plain"],
    ["/sitemap.xml", "application/xml"],
  ]) {
    const { response } = await get(new URL(path, origin).href);
    check(response.status === 200, `${name}${path}: asset status ${response.status}`);
    check((response.headers.get("content-type") ?? "").startsWith(type), `${name}${path}: content type ${response.headers.get("content-type")}`);
  }

  const { body: robots } = await get(new URL("/robots.txt", origin).href);
  check(robots.includes(`Sitemap: ${origin}/sitemap.xml`), `${name}: robots.txt sitemap missing`);
  const { body: sitemap } = await get(new URL("/sitemap.xml", origin).href);
  const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  check(locations.length === paths.length, `${name}: sitemap has ${locations.length} URLs, expected ${paths.length}`);
  check(locations.every((url) => !/login|dashboard|\/api\/|status/.test(url)), `${name}: sitemap contains a private URL`);

  const { response: login } = await get(new URL("/login", origin).href);
  check(
    login.status >= 300 ||
      (login.headers.get("x-robots-tag") ?? "").includes("noindex"),
    `${name}/login: private response neither redirects nor carries noindex`,
  );

  const legacyHost = legacyHosts[name];
  if (legacyHost) {
    const legacy = await get(`https://${legacyHost}/paket?ref=seo-smoke`);
    check(
      [301, 308].includes(legacy.response.status),
      `${legacyHost}/paket: expected permanent redirect, got ${legacy.response.status}`,
    );
    check(
      legacy.response.headers.get("location") === new URL("/paket?ref=seo-smoke", origin).href,
      `${legacyHost}/paket: redirect target ${legacy.response.headers.get("location") ?? "missing"}`,
    );
  }
}

if (failures.length) {
  console.error(`SEO smoke check failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`SEO smoke check passed for ${bases.length} hosts.`);
