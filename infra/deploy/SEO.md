# Public search and icon contract

The canonical product hosts are `laundry`, `booking`, `resto`, `kos`, `kas`, and
`absen` under `mumix.biz.id`; the hub is `www.mumix.biz.id`. The technical IDs
`order` and `cash` remain in commands, directories, databases, and queues.
`resto.mumix.biz.id` and `kas.mumix.biz.id` serve the former order and cash
applications respectively.

## Indexable URL set

Each product exposes exactly `/`, `/paket`, and `/faq` in its own sitemap. The
hub exposes only `/`. Each public page is self-canonical on its own host. Product
pages never canonicalize to `www`. Titles, descriptions, and H1s are maintained
in `apps/<product>/src/seo/site.mjs`; public page copy must stay specific to that
URL so pricing and FAQ pages do not compete with the product overview.

Private surfaces such as login, dashboard, admin, status/order tokens, member
portals, and APIs receive `X-Robots-Tag: noindex, nofollow` and
`Cache-Control: private, no-store` from the application route configuration.
They are intentionally not listed under `Disallow` in `robots.txt` when the
indexing signal depends on `noindex`; a blocked crawler cannot read that signal.
`/api/` is the only path prefix disallowed for crawling.

## Icon and manifest deployment

The generated files live in each application's `public/` directory. Product
images must copy `public/` into `.next/standalone/public`; otherwise the
standalone server returns 404 for icons even though the build succeeds. The
product Dockerfiles and static bundlers enforce this copy. Keep the files in
`design-system/seo/` as the source for shared schema and icon generation.

Regenerate assets from the repository root when a product name, color, or glyph
changes:

```sh
node design-system/seo/generate-assets.mjs
```

The generator uses the Sharp and Fontkit dependencies already present in the
product applications. It writes the multi-size ICO, PNG icons, maskable icon,
Apple touch icon, social image, and manifest. Commit the generated files so
each image build remains independent of the generator.

## Host cutover and legacy redirects

`order.mumix.biz.id` and `cash.mumix.biz.id` remain DNS aliases but redirect
permanently to `resto.mumix.biz.id` and `kas.mumix.biz.id`. The application
proxies perform a 308 redirect for every path, preserving the path and query.
This keeps old links alive while ensuring only the canonical host returns page
content. An equivalent edge redirect rule may be added in Cloudflare, but it
must preserve path and query and must not redirect the canonical host.

Keep the legacy DNS records and redirects for at least a year. Do not roll back
to a canonical host that still redirects; rolling back an application release
must keep the old-to-new redirect contract.

After the production deployment:

1. Verify `https://resto.mumix.biz.id` and `https://kas.mumix.biz.id` return
   `200` for `/`, `/paket`, and `/faq`.
2. Verify the old hosts return a permanent redirect to the equivalent path on
   the new host, with query parameters preserved.
3. Submit the new sitemaps and use Search Console Change of Address where
   available. Monitor 404, redirect, and index-coverage reports.
4. Enable Cloudflare **Always Use HTTPS** so HTTP requests reach HTTPS in one
   redirect.

Before deploying the cutover, update the persisted production application
origins without regenerating secrets:

```dotenv
# apps/order/.env
APP_ORIGIN=https://resto.mumix.biz.id

# apps/cash/.env
APP_ORIGIN=https://kas.mumix.biz.id
```

These values are used for password-recovery links, table QR URLs, CSRF origin
checks, and member portal links. Leaving them on the legacy hosts would make
those flows disagree with the canonical host even though the redirects work.
Preserve all other values, file ownership, and permissions.

## Post-deploy verification

Run the smoke check against the deployed hosts after each release:

```sh
node infra/verify/seo-smoke.mjs
```

It checks public status, canonical URLs, robots signals, single H1, structured
data, robots.txt, sitemaps, private noindex headers, and anonymous access to
icons and manifests. Pass one or more base URLs to replace the default host list.

Then verify manually:

- Google Search Console Domain Property for `mumix.biz.id` plus URL Inspection
  for every public URL after deployment. Submit each host's sitemap.
- Bing Webmaster Tools sitemap submission and URL Inspection, importing the
  Search Console properties when available.
- Schema Markup Validator and Rich Results Test for each JSON-LD type. A valid
  FAQPage does not guarantee a FAQ rich result.
- Favicon retrieval as Googlebot, image dimensions and content types, and mobile
  results after recrawl. Google chooses the displayed favicon, so appearance is
  not immediate or guaranteed.
- Mobile LCP, CLS, and INP in PageSpeed Insights. The authenticated header still
  reads session cookies in the root layout, so public HTML is dynamic and must
  not be given shared cache headers yet. Splitting the public shell from the
  session-aware header is the remaining caching improvement; assets already have
  explicit public cache headers. Do not cache HTML that contains a session-aware
  header.
