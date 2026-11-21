# Playwright E2E

Use a dedicated test stack with the four database migrations applied, Redis, a private MinIO bucket, and the media worker. Set `ADMIN_WA` and the shared `MEDIA_DELIVERY_TOKEN` before starting the frontend, and include `botanical,nocturne` in `ORDER_THEME_IDS`.

Seed an Admin if needed. With the Compose auth service running, pass the chosen test credentials through the environment.

```sh
export ADMIN_EMAIL ADMIN_PASSWORD
docker compose exec -e ADMIN_EMAIL -e ADMIN_PASSWORD auth-service node dist/create-admin.js
```

From the repository root, install dependencies and run the suite against the frontend URL. Chromium can be installed by Playwright or selected with `E2E_CHROMIUM_PATH`.

```sh
pnpm --dir tests/e2e install --frozen-lockfile
pnpm --dir tests/e2e exec playwright install chromium
export E2E_BASE_URL=http://localhost:3000
export E2E_ADMIN_EMAIL="$ADMIN_EMAIL" E2E_ADMIN_PASSWORD="$ADMIN_PASSWORD"
pnpm --dir tests/e2e test
```

The test creates unique customers, assignments, and guest responses. Use the frontend's HTTPS URL when a reverse proxy supplies ingress.
