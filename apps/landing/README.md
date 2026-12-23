# Mumix Landing

The public catalogue at `www.mumix.biz.id` links to six [product hosts](../../README.md). Use the Mumix brand and local SVG artwork. Verify every destination before publishing the catalogue.

Astro and Tailwind build static pages. Non-root Nginx serves the output on port 8080. The runtime has no application database, Node process or persistent volume. Keep content usable without JavaScript and respect reduced motion.

## Development

From `apps/landing` run `npm ci`, `npm ci --prefix tooling`, `npm run lint`, `npm run typecheck`, `npm run build` and `npm test`. The [Ubuntu Native workflow](../../infra/runner/README.md) also checks navigation, all six destinations, overflow, desktop and mobile layouts, HTTP 404, `/healthz` and image security.

## Operations

Use the [VPS runbook](../../infra/README.md) with `PRODUCT=landing`. Route HTTPS through the external `proxy` network to `http://landing-frontend:8080`. Preserve the `landing` project name and record the rollback tag printed during rollout.

For a legacy `mumix-frontend` installation, verify the Compose project and service labels are `mumix` and `frontend`. Retain its image ID, rollback tag and upstream settings. Bring up Landing separately, verify internal health, switch the proxy and run `make verify PRODUCT=landing VERIFY_PUBLIC=1`. Retire the old container only after the new route passes. On failure restore the original upstream and port. Never tear down another project.
