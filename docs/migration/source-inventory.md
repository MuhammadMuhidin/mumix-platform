# Inventaris baseline dari Git

Inventaris ini menggunakan hanya file terlacak di SHA sumber pada laporan audit. Daftar ENV hanya memuat nama. Hash SHA-256 dihitung dari isi blob sebelum perubahan path. Daftar rute berasal dari file Next.js dan deklarasi route Fastify. Kontrak payload tetap bersumber pada skema dan handler produk.

## Landing

Commit `f1f8d420fa46bc7018f338bd102253097f54ecce` dengan `16` file. Tree `14b5b52417b858da04a1087761e88888dc292a58`.

### Distribusi file

| Path | Jumlah |
| --- | ---: |
| `(root)` | 8 |
| `.github` | 1 |
| `nginx` | 1 |
| `public` | 3 |
| `src` | 2 |
| `tests` | 1 |

### Versi dependensi

| Manifest | Dependensi runtime | Dependensi pengembangan |
| --- | --- | --- |
| `package.json` | `@tailwindcss/vite@4.3.5`<br>`astro@7.4.13`<br>`tailwindcss@4.3.5` | — |

### Artefak yang dipertahankan

| Path | SHA-256 |
| --- | --- |
| `.github/workflows/ci.yml` | `9efabd9213cdc8ec78db0f45f53af30e6bfd2dfe3764dc3f9e8ab545baac9355` |
| `Dockerfile` | `2cbc48c582d38f60b88170543a9a542440df1ef36daa59993462a44d9023123f` |
| `docker-compose.yml` | `265ca2785cfda85c5ad63dd4e10bc90880bbf97f74350fd5a16aa523d041b3c9` |

### Rute halaman dan HTTP

- `GET /` dan aset lokal `/_astro/` serta `/assets/`. `GET /healthz` didefinisikan di Nginx.
- Nginx meneruskan path legacy yang tidak cocok dengan file lokal ke Wedding melalui `308` dengan path dan query utuh. Aset yang tidak ditemukan memberi `404`.

## Wedding

Commit `9958a5e890db5eb707d55345c11b1796cd5afc53` dengan `511` file. Tree `a09dd5de1a3f46e34449ffb884a602a045408350`.

### Distribusi file

| Path | Jumlah |
| --- | ---: |
| `(root)` | 6 |
| `.github` | 3 |
| `docs` | 7 |
| `infra` | 19 |
| `scripts` | 2 |
| `services` | 450 |
| `tests` | 24 |

### Versi dependensi

| Manifest | Dependensi runtime | Dependensi pengembangan |
| --- | --- | --- |
| `services/auth-service/package.json` | `@prisma/adapter-pg@7.10.1`<br>`@prisma/client@7.10.1`<br>`argon2@0.45.2`<br>`fastify@5.12.8`<br>`ioredis@6.0.0`<br>`pino@10.4.0`<br>`zod@4.6.7` | `@eslint/js@9.39.5`<br>`@types/node@^24.0.0`<br>`eslint@9.39.5`<br>`knip@6.47.0`<br>`prisma@7.10.1`<br>`tsc-alias@^1.8.16`<br>`typescript@5.9.3`<br>`typescript-eslint@8.73.0`<br>`vitest@5.1.1` |
| `services/invitation-service/package.json` | `@prisma/adapter-pg@7.10.1`<br>`@prisma/client@7.10.1`<br>`fastify@5.12.8`<br>`ioredis@6.0.0`<br>`sanitize-html@2.18.2`<br>`zod@4.6.7` | `@electric-sql/pglite@0.4.3`<br>`@electric-sql/pglite-socket@0.1.3`<br>`@eslint/js@9.39.5`<br>`@types/node@^24.0.0`<br>`@types/sanitize-html@2.16.2`<br>`eslint@9.39.5`<br>`knip@6.47.0`<br>`prisma@7.10.1`<br>`tsc-alias@^1.8.16`<br>`typescript@5.9.3`<br>`typescript-eslint@8.73.0`<br>`vitest@5.1.1` |
| `services/media-service/package.json` | `@aws-sdk/client-s3@3.1173.0`<br>`@aws-sdk/s3-request-presigner@3.1173.0`<br>`@prisma/adapter-pg@7.10.1`<br>`@prisma/client@7.10.1`<br>`bullmq@6.7.8`<br>`fastify@5.12.8`<br>`ioredis@5.11.1`<br>`sharp@0.35.5`<br>`zod@4.6.7` | `@electric-sql/pglite@0.4.3`<br>`@electric-sql/pglite-socket@0.1.3`<br>`@eslint/js@9.39.5`<br>`@types/node@^24.0.0`<br>`eslint@9.39.5`<br>`knip@6.47.0`<br>`prisma@7.10.1`<br>`tsc-alias@^1.8.16`<br>`typescript@5.9.3`<br>`typescript-eslint@8.73.0`<br>`vitest@5.1.1` |
| `services/order-service/package.json` | `@prisma/adapter-pg@7.10.1`<br>`@prisma/client@7.10.1`<br>`fastify@5.12.8`<br>`zod@4.6.7` | `@electric-sql/pglite@0.4.3`<br>`@electric-sql/pglite-socket@0.1.3`<br>`@eslint/js@9.39.5`<br>`@types/node@^24.0.0`<br>`eslint@9.39.5`<br>`knip@6.47.0`<br>`prisma@7.10.1`<br>`tsc-alias@^1.8.16`<br>`typescript@5.9.3`<br>`typescript-eslint@8.73.0`<br>`vitest@5.1.1` |
| `services/web-frontend/package.json` | `next@16.4.6`<br>`react@19.3.1`<br>`react-dom@19.3.1`<br>`zod@4.6.7` | `@types/node@^24.0.0`<br>`@types/react@^19.3.0`<br>`@types/react-dom@^19.3.0`<br>`eslint@9.39.5`<br>`eslint-config-next@16.4.6`<br>`knip@6.47.0`<br>`typescript@5.9.3`<br>`vitest@5.1.1` |
| `tests/e2e/package.json` | — | `@playwright/test@1.57.0` |

### Artefak yang dipertahankan

| Path | SHA-256 |
| --- | --- |
| `.github/workflows/ci.yml` | `8c122e2dca7e8895f9db705f26a1b9492e2443ef7acd1270737a194f13903822` |
| `.github/workflows/docker-build-preflight.yml` | `7965130d93db4de345287625fd6253d44437dcddb1bc0642733f84948b63faa7` |
| `.github/workflows/security.yml` | `e76ec3cbec8c9cedac4fbbc183f8b9bea039d7934c309ffdde0682511caf509f` |
| `docker-compose.yml` | `b35cbe29815cce54a9af771eb7c9404fed280cc45fffa670f0e02f061767801c` |
| `infra/deploy/migrate.Dockerfile` | `185ed31dfd9c9c56096e9a9a64eb26cb9a25965ca5cf619f122bb9597336fe43` |
| `infra/minio/Dockerfile` | `bc75d837db5407db320cb6f0a9dea3c1dc68bbd54c804df89f7e2b6e9a6cc576` |
| `infra/minio/Dockerfile.mc` | `153ade55b645db00343433e715cf00e4be0036847a5b292341f3bf53ad2d5ba1` |
| `services/auth-service/Dockerfile` | `5ca0e60519933f04f1a0825ebd8cad42ce1ae198565e125ebd05715f633e1b89` |
| `services/auth-service/pnpm-lock.yaml` | `d945c8ce72ee597adfac906e4bd2179298c37e578d94ea7b58a32c2474b18c5d` |
| `services/auth-service/prisma/migrations/20261121130705_init/migration.sql` | `22b5224c064e407820e5f791c25e417a95f02bac74269e610ca098a4b99a4051` |
| `services/auth-service/prisma/schema.prisma` | `a2c44f36d907642c010094c17229bcb88010e40626995a8bd6ba309cfab20d36` |
| `services/backend/Dockerfile` | `0b08987a6885b777dd0b74866c4ace89559b68d493793c2c34d6d0dcae3f575b` |
| `services/invitation-service/Dockerfile` | `fc1ba2fdc2fa6a04d477c7b603e2c182e2b30cbba925667b91e961bff3dee64c` |
| `services/invitation-service/pnpm-lock.yaml` | `f8c83af5dd4f72b63b312d04a65a41d019929c3a0703dbd666c4d66480129b1a` |
| `services/invitation-service/prisma/migrations/20261121150000_create_invitations/migration.sql` | `821b51042c863a15672d717661916ea640c8638014f716151fbc15db0b787a25` |
| `services/invitation-service/prisma/migrations/20261122160000_theme_presentations/migration.sql` | `bb09e767422a64ec7f4db21a398793fe465de5823e1ebdc01c2f9fd3d225221f` |
| `services/invitation-service/prisma/migrations/20261122190000_minimal_theme_copy/migration.sql` | `7fd2b6e96231e3efe75e14cff9e64050a23719ddb7b1f2a670a85ba3e9a702b3` |
| `services/invitation-service/prisma/migrations/20261122210000_theme_pricing_version/migration.sql` | `57c707be69361bd4ad81de2a919f6f67ae427d0f92844d7e3a0700e0c4d11276` |
| `services/invitation-service/prisma/migrations/20261123080000_optional_wedding_verse_demo/migration.sql` | `a85cde5e4494fe335122f75a4a147c57c9f3b90ff2d384ea9f350609cb24c812` |
| `services/invitation-service/prisma/migrations/20261123210000_indonesian_demo_photo_assets/migration.sql` | `d7c827edd6531235a203c8f36863aa60006455c32f262704964e2ea2c91fb8b9` |
| `services/invitation-service/prisma/migrations/20261124120000_expand_demo_photo_gallery/migration.sql` | `43a0af39f284a0aa26963b7601977f7f1c6ef420edd6bd3f263e5e94d1e12642` |
| `services/invitation-service/prisma/migrations/20261124133000_gallery_lightbox_label/migration.sql` | `7dc56681ce7ea6b3c9c7ab6cbd771fe831ded61567588108d38ffe281ce879cb` |
| `services/invitation-service/prisma/migrations/20261124150000_version_demo_cover_assets/migration.sql` | `5e295dbe6153b7c4ca3651b691c59e81fc1bcc6d90fa22970c666828f296f2d2` |
| `services/invitation-service/prisma/migrations/20261124170000_version_demo_gallery_assets/migration.sql` | `08d94e20ca6c6751b31faf33a2a127d9ef72db6cbdb39764fa642a66a493e536` |
| `services/invitation-service/prisma/migrations/20261124180000_version_demo_portrait_assets/migration.sql` | `977ccb77a97addb536c7af3446c8f00e7342fab37707acfdda7f880b32028d3b` |
| `services/invitation-service/prisma/migrations/20261124190000_shared_demo_wedding_video/migration.sql` | `e9ade7de8d4d161e4a97493aedfda69f54c22fd66f709199858158564f73fac0` |
| `services/invitation-service/prisma/migrations/20261124200000_event_google_maps_label/migration.sql` | `4d518e9c77ec75de122924dbc060d191a2f18395e5c053dabb79d91defc97953` |
| `services/invitation-service/prisma/migrations/20261125010000_postmark_theme/migration.sql` | `63f9526c0728bd2feef8e3840491208b6ace83e5e8408a4a3e8b1e99bbc4b9a2` |
| `services/invitation-service/prisma/migrations/20261125020000_postmark_demo_cover/migration.sql` | `cf995c08a9ac6403fe9d3587d02db3def2cc0b83af5cdfbc883e61bc37761b17` |
| `services/invitation-service/prisma/migrations/20261125130000_minangkala_theme/migration.sql` | `0f3b955466c9f10d959b2fa5d0eabd3c2ce10955c3ebb93714193556be08ada3` |
| `services/invitation-service/prisma/schema.prisma` | `356830f89b59e0e4d462dfc0c7468716872b25d2c12dd89832e4626ff900b02d` |
| `services/media-service/Dockerfile` | `ea48edfffe147ad79a7c726170b232c0c2296ca2bf5117582d21ccb660ed3336` |
| `services/media-service/pnpm-lock.yaml` | `ed4fb1118a6e7568bc57a3d68504ed349a685ab256f3ff55edbbf62ccc8d72c6` |
| `services/media-service/prisma/migrations/20261121140000_create_media_assets/migration.sql` | `c11e0bf9165e6cea4fc5b82a8d95aceb195de032c254cec19043bd58e22309b9` |
| `services/media-service/prisma/migrations/20261124163000_stable_media_slots/migration.sql` | `410acd6f0af41c01880622bd6ad0ec57bdade74b38b16441a547d15dfb8b00ba` |
| `services/media-service/prisma/schema.prisma` | `e1d26f1923590a82fe031f332b32f169a72bfbc75a9680d5ac55ef0feff86d68` |
| `services/order-service/Dockerfile` | `edd8dfd644a3921a28900e4b53561901ede55370934d77bcd96a1d54a549bc9c` |
| `services/order-service/pnpm-lock.yaml` | `abc636bbdf86f1ce6aede350651b4b1ffcf1df5e634b207d76c647d6a760139f` |
| `services/order-service/prisma/migrations/20261121133000_create_orders/migration.sql` | `f8588a98c7ab2b4fc33696473c5af8a7583e72d37117e28c3693bebadab123fe` |
| `services/order-service/prisma/migrations/20261122210000_theme_availability/migration.sql` | `b839d17aed662aded74b32a0abfe9888b8d657812d523f5d22795198cbabc8ee` |
| `services/order-service/prisma/migrations/20261122213000_default_new_themes_inactive/migration.sql` | `7d97be2505b5b929078b8ee85f6328713c0e7cd3b1663ae378ff5d9c52a0ea9b` |
| `services/order-service/prisma/migrations/20261125010000_postmark_availability/migration.sql` | `61cb5f8782773f722d4c053359609c70bd9b585b763174b513cb368464f48e82` |
| `services/order-service/prisma/migrations/20261125130000_minangkala_availability/migration.sql` | `b04da8e847c954ab22e3871d5301991e632b663b24b2eabf46828d19f4373812` |
| `services/order-service/prisma/schema.prisma` | `fe51868f24f4173df77092c36a27df77daeea0205f277eb3c0d6489ed82aff14` |
| `services/web-frontend/Dockerfile` | `89d67963039ceaaaae409e0298ad4c4c39f2b1c88bad216b67cf6dce3f614a9f` |
| `services/web-frontend/pnpm-lock.yaml` | `0027e05e6462a21e76a378cf7aa98804b74aeee41d771032e2c89f28179b8086` |
| `tests/e2e/pnpm-lock.yaml` | `af70d42204309bb4d87522d3570d9959d06e3f0a4a4e431a41f2101c6059c901` |

### Nama environment

| Sumber | Nama |
| --- | --- |
| `.env.example` | `ADMIN_WA`, `AUTH_DB_NAME`, `AUTH_DB_PASSWORD`, `AUTH_DB_RUNTIME_PASSWORD`, `AUTH_DB_USER`, `AUTH_REDIS_PASSWORD`, `INVITATION_DB_NAME`, `INVITATION_DB_PASSWORD`, `INVITATION_DB_RUNTIME_PASSWORD`, `INVITATION_DB_USER`, `INVITATION_REDIS_PASSWORD`, `INVITATION_TRUST_PROXY`, `MEDIA_DB_NAME`, `MEDIA_DB_PASSWORD`, `MEDIA_DB_RUNTIME_PASSWORD`, `MEDIA_DB_USER`, `MEDIA_DELIVERY_TOKEN`, `MEDIA_REDIS_PASSWORD`, `MINIO_APP_PASSWORD`, `MINIO_APP_USER`, `MINIO_ROOT_PASSWORD`, `MINIO_ROOT_USER`, `ORDER_DB_NAME`, `ORDER_DB_PASSWORD`, `ORDER_DB_RUNTIME_PASSWORD`, `ORDER_DB_USER`, `ORDER_STATUS_SYNC_TOKEN`, `POSTGRES_PASSWORD`, `TRUST_INGRESS_REAL_IP`, `WEDDING_BACKEND_CPUS`, `WEDDING_NODE_CPUS`, `WEDDING_WORKER_CPUS` |
| `services/auth-service/.env.example` | `DATABASE_URL`, `PORT`, `REDIS_URL`, `SESSION_TTL_SECONDS` |
| `services/invitation-service/.env.example` | `AUTH_SERVICE_URL`, `DATABASE_URL`, `INVITATION_TRUST_PROXY`, `MEDIA_DELIVERY_TOKEN`, `ORDER_SERVICE_URL`, `ORDER_STATUS_SYNC_TOKEN`, `PORT`, `REDIS_URL` |
| `services/media-service/.env.example` | `DATABASE_URL`, `MEDIA_DELIVERY_TOKEN`, `MINIO_ACCESS_KEY`, `MINIO_BUCKET`, `MINIO_ENDPOINT`, `MINIO_SECRET_KEY`, `ORDER_SERVICE_URL`, `PORT`, `REDIS_URL` |
| `services/order-service/.env.example` | `AUTH_SERVICE_URL`, `DATABASE_URL`, `ORDER_STATUS_SYNC_TOKEN`, `PORT` |
| `services/web-frontend/.env.example` | `ADMIN_WA`, `AUTH_SERVICE_URL`, `INVITATION_SERVICE_URL`, `MEDIA_DELIVERY_TOKEN`, `MEDIA_SERVICE_URL`, `ORDER_SERVICE_URL`, `PORT`, `TRUST_INGRESS_REAL_IP` |
| `docker-compose.yml` (interpolasi) | `ADMIN_WA`, `AUTH_DB_NAME`, `AUTH_DB_PASSWORD`, `AUTH_DB_RUNTIME_PASSWORD`, `AUTH_DB_USER`, `AUTH_REDIS_PASSWORD`, `COMPOSE_PROJECT_NAME`, `INVITATION_DB_NAME`, `INVITATION_DB_PASSWORD`, `INVITATION_DB_RUNTIME_PASSWORD`, `INVITATION_DB_USER`, `INVITATION_REDIS_PASSWORD`, `INVITATION_TRUST_PROXY`, `MEDIA_DB_NAME`, `MEDIA_DB_PASSWORD`, `MEDIA_DB_RUNTIME_PASSWORD`, `MEDIA_DB_USER`, `MEDIA_DELIVERY_TOKEN`, `MEDIA_REDIS_PASSWORD`, `MINIO_APP_PASSWORD`, `MINIO_APP_USER`, `MINIO_ROOT_PASSWORD`, `MINIO_ROOT_USER`, `ORDER_DB_NAME`, `ORDER_DB_PASSWORD`, `ORDER_DB_RUNTIME_PASSWORD`, `ORDER_DB_USER`, `ORDER_STATUS_SYNC_TOKEN`, `POSTGRES_PASSWORD`, `TRUST_INGRESS_REAL_IP`, `WEDDING_AUTH_IMAGE_TAG`, `WEDDING_BACKEND_CPUS`, `WEDDING_BACKEND_IMAGE_TAG`, `WEDDING_FRONTEND_IMAGE_TAG`, `WEDDING_MINIO_IMAGE_TAG`, `WEDDING_MINIO_INIT_IMAGE_TAG`, `WEDDING_NODE_CPUS`, `WEDDING_WORKER_CPUS` |

Referensi literal Node/Python di source, tooling dan tes (termasuk yang berasal dari runner atau proses anak)

`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_WA`, `AUTH_SERVICE_URL`, `CI`, `DATABASE_URL`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`, `E2E_BASE_URL`, `E2E_CHROMIUM_PATH`, `E2E_MINANGKALA_VISUAL`, `E2E_RESPONSIVE_SCREENSHOTS`, `INVITATION_SERVICE_URL`, `MEDIA_DELIVERY_TOKEN`, `MEDIA_SERVICE_URL`, `NODE_ENV`, `ORDER_SERVICE_URL`, `TRUST_INGRESS_REAL_IP`

### Rute halaman dan HTTP

| Rute | Metode atau jenis | Sumber |
| --- | --- | --- |
| `/auth/login` | POST internal | `services/auth-service/src/modules/auth/auth.route.ts` |
| `/auth/logout` | POST internal | `services/auth-service/src/modules/auth/auth.route.ts` |
| `/auth/session` | GET internal | `services/auth-service/src/modules/auth/auth.route.ts` |
| `/health` | GET internal | `services/auth-service/src/modules/health/health.route.ts` |
| `/users` | GET internal | `services/auth-service/src/modules/users/users.route.ts` |
| `/users/:id/activate` | PATCH internal | `services/auth-service/src/modules/users/users.route.ts` |
| `/users` | POST internal | `services/auth-service/src/modules/users/users.route.ts` |
| `/users/:id/deactivate` | PATCH internal | `services/auth-service/src/modules/users/users.route.ts` |
| `/users/:id/reset-password` | POST internal | `services/auth-service/src/modules/users/users.route.ts` |
| `/health` | GET internal | `services/invitation-service/src/modules/health/health.route.ts` |
| `/orders/:orderId/invitation` | GET internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/orders/:orderId/invitation` | PUT internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/orders/:orderId/invitation/publish` | POST internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/orders/:orderId/invitation/response-counts` | GET internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/orders/:orderId/invitation/responses` | GET internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/admin/invitations/:orderId` | GET internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/admin/invitations/:orderId/expire` | POST internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/internal/public-invitations/:slug` | GET internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/:slug` | GET internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/:slug/wishes` | GET internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/:slug/wishes` | POST internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/:slug/rsvp` | POST internal | `services/invitation-service/src/modules/invitations/invitations.route.ts` |
| `/health` | GET internal | `services/media-service/src/modules/health/health.route.ts` |
| `/internal/orders/:orderId/media/:id` | GET internal | `services/media-service/src/modules/media/media.route.ts` |
| `/orders/:orderId/media` | GET internal | `services/media-service/src/modules/media/media.route.ts` |
| `/orders/:orderId/media/publish` | POST internal | `services/media-service/src/modules/media/media.route.ts` |
| `/orders/:orderId/media/uploads` | POST internal | `services/media-service/src/modules/media/media.route.ts` |
| `/orders/:orderId/media/:id/confirm` | POST internal | `services/media-service/src/modules/media/media.route.ts` |
| `/orders/:orderId/media/:id` | DELETE internal | `services/media-service/src/modules/media/media.route.ts` |
| `/health` | GET internal | `services/order-service/src/modules/health/health.route.ts` |
| `/admin/orders` | POST internal | `services/order-service/src/modules/orders/orders.route.ts` |
| `/admin/themes` | GET internal | `services/order-service/src/modules/orders/orders.route.ts` |
| `/admin/themes/:themeId/availability` | PATCH internal | `services/order-service/src/modules/orders/orders.route.ts` |
| `/admin/orders/pending` | GET internal | `services/order-service/src/modules/orders/orders.route.ts` |
| `/admin/monitoring` | GET internal | `services/order-service/src/modules/orders/orders.route.ts` |
| `/orders` | GET internal | `services/order-service/src/modules/orders/orders.route.ts` |
| `/orders/history` | GET internal | `services/order-service/src/modules/orders/orders.route.ts` |
| `/internal/themes/availability` | GET internal | `services/order-service/src/modules/orders/orders.route.ts` |
| `/internal/orders/:id/status` | GET internal | `services/order-service/src/modules/orders/orders.route.ts` |
| `/internal/orders/:id/status` | PATCH internal | `services/order-service/src/modules/orders/orders.route.ts` |
| `/admin/login` | Halaman | `services/web-frontend/src/app/(admin)/admin/login/page.tsx` |
| `/admin` | Halaman | `services/web-frontend/src/app/(admin)/admin/page.tsx` |
| `/dashboard/[orderId]` | Halaman | `services/web-frontend/src/app/(customer)/dashboard/[orderId]/page.tsx` |
| `/dashboard/[orderId]/review` | Halaman | `services/web-frontend/src/app/(customer)/dashboard/[orderId]/review/page.tsx` |
| `/dashboard/login` | Halaman | `services/web-frontend/src/app/(customer)/dashboard/login/page.tsx` |
| `/dashboard` | Halaman | `services/web-frontend/src/app/(customer)/dashboard/page.tsx` |
| `/[slug]` | Halaman | `services/web-frontend/src/app/(public)/[slug]/page.tsx` |
| `/cart` | Halaman | `services/web-frontend/src/app/(public)/cart/page.tsx` |
| `/collections` | Halaman | `services/web-frontend/src/app/(public)/collections/page.tsx` |
| `/demo/[themeId]` | Halaman | `services/web-frontend/src/app/(public)/demo/[themeId]/page.tsx` |
| `/` | Halaman | `services/web-frontend/src/app/(public)/page.tsx` |
| `/api/media/[slug]/[assetId]` | GET | `services/web-frontend/src/app/api/media/[slug]/[assetId]/route.ts` |
| `/api/orders/[orderId]/media/preview/[assetId]` | GET | `services/web-frontend/src/app/api/orders/[orderId]/media/preview/[assetId]/route.ts` |
| `/api/orders/[orderId]/media` | POST | `services/web-frontend/src/app/api/orders/[orderId]/media/route.ts` |
| `/api/orders/[orderId]/responses/export` | GET | `services/web-frontend/src/app/api/orders/[orderId]/responses/export/route.ts` |
| `/health` | GET | `services/web-frontend/src/app/health/route.ts` |

## Cash

Commit `390f8b5644083a755179c7b19cff07d22a7f812f` dengan `187` file. Tree `6a691a4ee4c53738f7ca306e37cede8441c4f0b4`.

### Distribusi file

| Path | Jumlah |
| --- | ---: |
| `(root)` | 19 |
| `.github` | 1 |
| `docs` | 19 |
| `infra` | 13 |
| `prisma` | 12 |
| `scripts` | 4 |
| `src` | 96 |
| `tests` | 23 |

### Versi dependensi

| Manifest | Dependensi runtime | Dependensi pengembangan |
| --- | --- | --- |
| `infra/operator/package.json` | `argon2@0.45.2`<br>`pg@8.23.1`<br>`prisma@7.10.1`<br>`tsx@4.23.15`<br>`zod@4.6.7` | — |
| `package.json` | `@aws-sdk/client-s3@3.1178.0`<br>`@fontsource/noto-sans@5.3.0`<br>`@prisma/adapter-pg@7.10.1`<br>`@prisma/client@7.10.1`<br>`argon2@0.45.2`<br>`next@16.4.6`<br>`pdfkit@0.21.0`<br>`pg@8.23.1`<br>`react@19.3.1`<br>`react-dom@19.3.1`<br>`sharp@0.35.5`<br>`zod@4.6.7` | `@axe-core/playwright@4.14.1`<br>`@playwright/test@1.65.1`<br>`@types/node@24.19.4`<br>`@types/pdfkit@0.17.7`<br>`@types/pg@8.23.1`<br>`@types/react@19.3.3`<br>`@types/react-dom@19.3.0`<br>`eslint@9.39.5`<br>`eslint-config-next@16.4.6`<br>`prettier@3.10.1`<br>`prisma@7.10.1`<br>`tsx@4.23.15`<br>`typescript@5.9.3` |

### Artefak yang dipertahankan

| Path | SHA-256 |
| --- | --- |
| `.github/workflows/verify.yml` | `b9fa0b31582f5506c4bb1b654df973a53f656c4658722c978e9d6fb31e0db8e2` |
| `Dockerfile` | `ba1c9d4f642804f8639b325c32c16a7800ad35a89994273015aea08e6f27c916` |
| `docker-compose.dev.yml` | `6921da4a3ff3ec25d58326d3c06c9846e083322d8df4192764f9175f4ed57546` |
| `docker-compose.prod.yml` | `93a3993e4667557353a1df8e2265998a1606094902e6f378dcec6dfe8b89ab51` |
| `docker-compose.proxy.yml` | `0f7f02ca0a4e0aaf468caf69a4b1f8ccb1fce847836208a6905d4bd9f9c8ddc5` |
| `docker-compose.yml` | `1c287a835c413fe969d283600fdb096d7b026d08068e78d9a812e899e2f0c57b` |
| `infra/migrations.sha256` | `ab3bea899e1b034d1fcdce07904ef739e0f34e32b2b05fe82b1387664b24b0e0` |
| `infra/operator/package-lock.json` | `78d6bf720f0f6d7634066e05878c4b7ec4669ade2a85dcb8e779759ab45073da` |
| `package-lock.json` | `25312cbd7bc8c5a40ac00d7643b995846c0f7838cedf96881c539e9e18e17c7e` |
| `prisma/migrations/202611260001_schema/migration.sql` | `74f3ff3192dbbea6ed0e628922f3c596be1c3bd322e2602e836d2368379ccc6f` |
| `prisma/migrations/202611260002_boundaries/migration.sql` | `458c178bcf43520c7162e8b9bfc5405f9aa80fa77c88907f4eeb823e6a9bce2f` |
| `prisma/migrations/202611260003_identity/migration.sql` | `6bcbf8d0996793da272f9c8990445816557d4c48f18be26eec653363e610c2fb` |
| `prisma/migrations/202611260004_control_accounts/migration.sql` | `ff3aee57a6c4f3ca2907ba7e06cea9f4870c71178fd89995804c0721affb9df8` |
| `prisma/migrations/202611260005_finance/migration.sql` | `4f83b5290fcbc8c6a2e38da2d10b7cc8d376f01d49e95ddb14134f686f115fac` |
| `prisma/migrations/202611270001_payments/migration.sql` | `6b99d350e68f75d098578357f79118dad853a259c157ea5cee3e14e1d1317a19` |
| `prisma/migrations/202611270002_reporting/migration.sql` | `90df8c191cb98c92e4b19161c10dafd2a12d6631b442ec8fd5e2d3a2ecde015d` |
| `prisma/migrations/202611280001_invoice_void/migration.sql` | `d10b84a4ecb75668f7468264aa6ab07a6b27011fd837c9fa5425e97a5c175731` |
| `prisma/migrations/202611290001_receipt_recovery/migration.sql` | `99ff2a302c678e122f8e317e37addc1faa2f0e188e4e2aafe48b089aa454e25b` |
| `prisma/migrations/202611290002_invoice_membership/migration.sql` | `97d23144616fe80dd34294f78b8f919c3a34efb10be5485b9dda2cc77323cf10` |
| `prisma/schema.prisma` | `11550fdfaef7c1467fca9d5a35f088897e5764ac1bdf63e891ab60660688adb1` |
| `tests/ops/seed.sql` | `a06d551b0c5cd680adb9378d73833538256bdb43003b758bb5dfbbb4ff6e442b` |

### Nama environment

| Sumber | Nama |
| --- | --- |
| `.env.example` | `APP_ORIGIN`, `CLAMD_HOST`, `CLAMD_PORT`, `CONTROL_DATABASE_URL`, `PUBLIC_DATABASE_URL`, `RATE_KEY`, `STORAGE_ACCESS_KEY`, `STORAGE_BUCKET`, `STORAGE_ENDPOINT`, `STORAGE_SECRET_KEY`, `TENANT_DATABASE_URL` |
| `docker-compose.dev.yml` (interpolasi) | `PG_PORT`, `S3_PORT` |
| `docker-compose.prod.yml` (interpolasi) | `APP_CPUS`, `APP_IMAGE`, `APP_MEMORY`, `APP_PORT`, `COMPOSE_PROJECT_NAME`, `DB_CPUS`, `DB_MEMORY`, `MIGRATOR_PASSWORD`, `OPERATOR_IMAGE`, `SCANNER_CPUS`, `SCANNER_MEMORY`, `STORAGE_CPUS`, `STORAGE_MEMORY` |
| `docker-compose.proxy.yml` (interpolasi) | `PROXY_NETWORK` |
| `docker-compose.yml` (interpolasi) | `APP_ORIGIN`, `COMPOSE_PROJECT_NAME`, `CONTROL_PASSWORD`, `MIGRATOR_PASSWORD`, `MINIO_ROOT_PASSWORD`, `MINIO_ROOT_USER`, `POSTGRES_PASSWORD`, `PUBLIC_PASSWORD`, `RATE_KEY`, `STORAGE_ACCESS_KEY`, `STORAGE_BUCKET`, `STORAGE_SECRET_KEY`, `TENANT_PASSWORD`, `TRUST_PROXY_IP`, `WHATSAPP_NUMBER` |

Referensi literal Node/Python di source, tooling dan tes (termasuk yang berasal dari runner atau proses anak)

`APP_ORIGIN`, `ARCHIVE`, `CASH_PROJECT`, `CASH_STATE_ROOT`, `CHROMIUM_PATH`, `MIGRATION_DATABASE_URL`, `NODE_ENV`, `TENANT_DATABASE_URL`, `TEST_DATABASE_URL`, `TEST_FIXTURES`, `WHATSAPP_NUMBER`

### Rute halaman dan HTTP

| Rute | Metode atau jenis | Sumber |
| --- | --- | --- |
| `/admin` | Halaman | `src/app/admin/page.tsx` |
| `/api/admin/accounts` | POST | `src/app/api/admin/accounts/route.ts` |
| `/api/admin/customers` | POST | `src/app/api/admin/customers/route.ts` |
| `/api/admin/overview` | GET | `src/app/api/admin/overview/route.ts` |
| `/api/admin/plans` | POST | `src/app/api/admin/plans/route.ts` |
| `/api/admin/subscriptions` | POST | `src/app/api/admin/subscriptions/route.ts` |
| `/api/auth/csrf` | GET | `src/app/api/auth/csrf/route.ts` |
| `/api/auth/login` | POST | `src/app/api/auth/login/route.ts` |
| `/api/auth/logout` | POST | `src/app/api/auth/logout/route.ts` |
| `/api/auth/redeem` | POST | `src/app/api/auth/redeem/route.ts` |
| `/api/auth/rotate` | POST | `src/app/api/auth/rotate/route.ts` |
| `/api/customer/availability` | GET | `src/app/api/customer/availability/route.ts` |
| `/api/customer/export` | GET | `src/app/api/customer/export/route.ts` |
| `/api/customer/finance` | GET, POST | `src/app/api/customer/finance/route.ts` |
| `/api/customer/finance/search` | POST | `src/app/api/customer/finance/search/route.ts` |
| `/api/customer/portal/preview` | POST | `src/app/api/customer/portal/preview/route.ts` |
| `/api/customer/portal` | GET, POST | `src/app/api/customer/portal/route.ts` |
| `/api/customer/proofs` | GET | `src/app/api/customer/proofs/route.ts` |
| `/api/customer/receipts` | GET, POST | `src/app/api/customer/receipts/route.ts` |
| `/api/customer/reconciliation` | GET | `src/app/api/customer/reconciliation/route.ts` |
| `/api/customer/search` | POST | `src/app/api/customer/search/route.ts` |
| `/api/customer/summary` | GET | `src/app/api/customer/summary/route.ts` |
| `/api/health/live` | GET | `src/app/api/health/live/route.ts` |
| `/api/health/ready` | GET | `src/app/api/health/ready/route.ts` |
| `/api/public/[slug]/export` | GET | `src/app/api/public/[slug]/export/route.ts` |
| `/api/public/[slug]/proofs` | POST | `src/app/api/public/[slug]/proofs/route.ts` |
| `/api/public/[slug]` | GET | `src/app/api/public/[slug]/route.ts` |
| `/dashboard/[view]` | Halaman | `src/app/dashboard/[view]/page.tsx` |
| `/dashboard` | Halaman | `src/app/dashboard/page.tsx` |
| `/dashboard/reports` | Halaman | `src/app/dashboard/reports/page.tsx` |
| `/dashboard/settings` | Halaman | `src/app/dashboard/settings/page.tsx` |
| `/dashboard/transparency` | Halaman | `src/app/dashboard/transparency/page.tsx` |
| `/login` | Halaman | `src/app/login/page.tsx` |
| `/member/[slug]/bukti` | Halaman | `src/app/member/[slug]/bukti/page.tsx` |
| `/member/[slug]/laporan` | Halaman | `src/app/member/[slug]/laporan/page.tsx` |
| `/member/[slug]` | Halaman | `src/app/member/[slug]/page.tsx` |
| `/` | Halaman | `src/app/page.tsx` |
