# AGENTS.md — `project-wedding-invitation-store` Engineering & Architecture Guide

You are acting as a **Senior Principal Software Engineer, System Architect, and Database Administrator** working on `project-wedding-invitation-store`. Every line of code, database migration, UI UX component, and background worker you produce must adhere strictly to the specifications, boundaries, and verification gates defined in this document.

> **Rule #0:** Always read `docs/business-process.md` before designing database schemas, API contracts, or implementing domain business logic.

---

## 1. System Overview & True Microservices Philosophy

`project-wedding-invitation-store` is an online wedding invitation storefront and publishing platform built as **Isolated Microservices within a Single Repository**—enforcing strict service autonomy without shared workspace code or shared databases.

### Core Architectural Principles
- **True Service Isolation (No Shared Workspace):** Do **not** use `pnpm-workspace.yaml`, `Turborepo`, or shared `packages/*`. Every folder inside `services/*` is an independent project with its own `package.json`, `tsconfig.json`, `prisma/`, and `Dockerfile`.
- **Database-per-Service:** Each backend service owns a dedicated PostgreSQL 16+ container/database (`auth-db`, `order-db`, `invitation-db`, `media-db`). Cross-service database queries or foreign keys are strictly forbidden.
- **Network-Only Inter-Service Communication:** Services communicate exclusively via internal Docker HTTP REST APIs (`http://<service-name>:<port>`) or Redis/BullMQ queues, validating 100% of external and internal payloads at runtime with **Zod**.
- **Library Maximization:** Prefer battle-tested libraries over custom hand-rolled utilities: `fastify`, `prisma`, `zod`, `ioredis`, `bullmq`, `@aws-sdk/client-s3`, `sharp`, `fluent-ffmpeg`, `pino`, `argon2`, `lucide-react`, `vitest`, and `playwright`.
- **Isolated Presentation Themes:** Every invitation theme owns its renderer, motion selector rules, and CSS inside `services/web-frontend/src/themes/<themeId>/`; only the chosen renderer is dynamically imported. Theme business content is stored in `Invitation.content`, and **all visible label strings, catalog metadata/prices, demo content, and demo responses come from `ThemePresentation` in invitation-db**, keyed by `themeId`. No hardcoded headings, taglines, labels, or example values inside runtime theme modules. Backend validates/stores the chosen `themeId` and provides presentation data via an internal-facing service endpoint.
- **Zero Dead Code Policy:** Never leave unused files, orphaned components, commented-out blocks, unused variables, empty folders, or unresolved imports (`knip` must report zero issues).

---

## 2. Repository, Network & Infrastructure Topology

Target deployment is orchestrated via `docker-compose.yml` using strict two-tier network isolation:

```text
project-wedding-invitation-store/
├── AGENTS.md                        # Global engineering, security & verification rules
├── docker-compose.yml               # Orchestrates services, isolated DBs, Redis & MinIO
├── docs/
│   └── business-process.md          # Domain rules, state machine, media limits & edge cases
├── services/
│   ├── web-frontend/                # Next.js (App Router, TS) + locked UI themes (src/themes/)
│   ├── auth-service/                # Fastify: Auth, RBAC, Redis sessions, customer user management (auth-db)
│   ├── order-service/               # Fastify: Theme assignment, order lifecycle, admin monitoring (order-db)
│   ├── invitation-service/          # Fastify: Invitation content, live /{slug}, guestbook & RSVP (invitation-db)
│   └── media-service/               # Fastify API + BullMQ media-worker (sharp/ffmpeg) + MinIO (media-db)
└── tests/
    └── e2e/                         # Root Playwright E2E suite for cross-service user journeys
```

### Network Topology (Internal Network vs. External UI Proxy)
1. **External Proxy Network (`proxy` — `external: true`):**
   - Managed externally by Reverse Proxy (Nginx Proxy Manager) with HTTPS termination.
   - **UI-Only Ingress:** **Only `web-frontend`** (Next.js on port `3000`)
   - `web-frontend` acts as the **Backend-for-Frontend (BFF)** via Server Actions and Next.js Route Handlers (`/api/*`). Client browsers never call backend microservices directly.
2. **Private Internal Network (`wedding-internal` — Docker bridge, `internal: true`):**
   - Connects `web-frontend`, all backend microservices (`auth-service`, `order-service`, `invitation-service`, `media-service`), all PostgreSQL instances (`*-db`), `redis`, and `minio`.
   - Service-to-service communication uses Docker internal DNS (`http://auth-service:4001`, `http://order-service:4002`, `http://invitation-service:4003`, `http://media-service:4004`).
   - **Zero Direct Exposure:** Backend microservices, `redis`, and `*-db` containers **must never** bind host `ports:` in production or attach to the external `proxy` network.

### Stateful Services & Container Rules
- **`redis` (Redis 7+):** Session store, sliding-window rate limiter, look-aside cache for live invitations, and BullMQ job broker.
- **`minio` (MinIO S3-Compatible Storage):** Stores original uploads, optimized WebP photos, `1200x630px` JPEG OpenGraph thumbnails, and compressed 720p MP4 videos.
- **Healthchecks & Graceful Shutdown:** Every container in `docker-compose.yml` **must** define an explicit `healthcheck`, persistent named volumes for stateful services (`*-db`, `redis`, `minio`), and `restart: unless-stopped`. All Node.js/Fastify/Next.js processes **must** handle `SIGTERM` / `SIGINT` (`stop_grace_period: 30s`) to drain HTTP servers, Prisma pools, Redis clients, and BullMQ workers cleanly.

---

## 3. Internal Service Modularity & Extensibility

To keep the codebase scalable as new microservices and features are added, structure every backend service using **Vertical Slice Architecture**:

```text
services/<service-name>/
├── AGENTS.md                        # Optional service-specific rules & API notes
├── Dockerfile
├── package.json
├── tsconfig.json
├── prisma/
│   ├── schema.prisma
│   └── migrations/
└── src/
    ├── modules/
    │   └── <feature>/
    │       ├── <feature>.route.ts   # HTTP routes & strict Zod input validation
    │       ├── <feature>.usecase.ts # Framework-agnostic business logic
    │       ├── <feature>.repo.ts    # Prisma database operations
    │       └── index.ts             # Public module API (only allowed import entry point)
    ├── shared/                      # prisma.ts, redis.ts, logger.ts, errors.ts, http-client.ts
    └── worker/                      # Optional BullMQ processors (e.g., media-service)
```

- **Adding New Microservices:** Create a new isolated folder `services/<new-service>/` with its own `Dockerfile`, dedicated PostgreSQL instance attached only to `internal`, `/health` endpoint, and a local `services/<new-service>/AGENTS.md` if it introduces specialized domain rules.

---

## 4. Concurrency, Caching & Media Pipeline Standards

### 4.1 Database Integrity & Concurrency Control
- **Optimistic Locking:** Include `version Int @default(1)` on mutable aggregate tables (`Order`, `Invitation`). Every update must verify `expectedVersion` and atomically increment `version`; if `count === 0`, return `409 Conflict` to prevent concurrent overwrites (e.g., Customer save vs. Admin manual expire).
- **Atomic Transactions & Unique Constraints:** Enforce database `UNIQUE` constraints on `username`/`email` and `slug`. Wrap critical state transitions and media quota checks inside `prisma.$transaction`.
- **Three-Layer Deletion Guard:**
  1. **DB Layer:** Use `onDelete: Restrict` on parent-child foreign keys.
  2. **Service Layer (`409 Conflict`):** Block deletion of customers or media attached to `ASSIGNED` or `LIVE` orders. Use soft-delete (`deletedAt`) for inactive historical customers.
  3. **UI Layer:** Disable destructive buttons and show active dependency counts.

### 4.2 Fail-Open Redis Caching & Anti-Stampede (`/{slug}`)
- Wrap all Redis cache and rate-limit calls in `try/catch` with a strict `50-100ms` timeout; fall back gracefully to PostgreSQL if Redis is degraded.
- **Cache Key Normalization:** Strip `?to=`, `utm_*`, and tracking query parameters when caching public invitation payloads (`inv:{slug}`) so viral WhatsApp shares hit a single cached entry instead of causing database stampedes. Render `?to=` dynamically on the frontend/edge.
- Trigger immediate cache invalidation (`DEL inv:{slug}`) whenever a customer edits a `LIVE` invitation or Admin triggers **Manual Expire**.

### 4.3 Two-Phase Media Pipeline (`media-service`)
- **Quota Guard & Presigned URLs:** Atomically verify order media quotas inside a transaction before creating a `MediaAsset` row in `PENDING` state and issuing a short-lived MinIO Presigned PUT URL. Transition to `ATTACHED` once upload verification succeeds.
- **Async BullMQ `media-worker`:** Process uploaded photos with `sharp` (WebP (up to 1920px) + dedicated `1200x630px` JPEG OpenGraph thumbnail `< 300 KB` for WhatsApp link previews) and transcode videos with `ffmpeg` to 720p H.264 MP4.
- **Garbage Collection Cron:** Daily BullMQ scheduled job deletes `PENDING` assets older than 24 hours and `ORPHANED` (replaced/deleted) assets older than 7 days from MinIO.

---

## 5. Defense-in-Depth Security & Code Hygiene

### 5.1 Frontend (`web-frontend`)
- Configure strict `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin` in `next.config.ts`.
- Never store session tokens in `localStorage` or `sessionStorage`; use `HttpOnly`, `Secure`, `SameSite=Lax` cookies.
- Never pass unescaped user content (`?to=`, guestbook wishes) into `dangerouslySetInnerHTML`.
- Handle **Loading, Empty, and Error** states cleanly on every data-driven view and require confirmation dialogs for irreversible actions.

### 5.2 Backend & Database Standards
- **TypeScript Strict:** `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`. Forbid `any`, `@ts-ignore`, `@ts-expect-error`, and unverified `!` assertions.
- **No Miss Import:** Use `@/*` path aliases cleanly within each service; zero unresolved or unused imports.
- **Input Validation & Rate Limiting:** Validate all body, query, and param inputs with `zod` (`.strict()`). Enforce RBAC authorization in every route handler. Apply Redis sliding-window rate limiting + honeypot protection on login and public RSVP/guestbook endpoints.
- **Structured Logging Redaction:** Configure `pino` across all services to redact `password`, `passwordHash`, `cookie`, `authorization`, and `sessionToken`. Propagate `x-request-id` across internal service calls.
- **Standard API Response Envelope:**
  ```ts
  { success: true, data: T, meta?: Record<string, unknown> }
  { success: false, error: { code: string, message: string, details?: unknown } }
  ```

---

## 6. Executable Commands & Verification Gate

Run service commands inside each service directory (`pnpm --dir services/<service-name> <cmd>`):
- **Start Full Stack:** `docker compose up -d`
- **Run Prisma Migration:** `pnpm --dir services/<service-name> prisma migrate dev --name <migration_name>`

### Mandatory Definition of Done
Never mark a task complete until all checks pass with zero errors:
1. **Typecheck:** `pnpm --dir services/<service-name> typecheck` (`tsc --noEmit` -> `0` errors)
2. **Lint:** `pnpm --dir services/<service-name> lint` (`0` errors/warnings)
3. **Dead Code & Unused Files:** `pnpm --dir services/<service-name> knip` (`0` unused exports/files)
4. **Unit & Integration Tests:** `pnpm --dir services/<service-name> test` (`vitest` covering RBAC, optimistic locking `409`, deletion guards, and quota limits)
5. **Cross-Service E2E Tests (when user flows change):** `pnpm --dir tests/e2e test` (`playwright`)
6. **Build:** `pnpm --dir services/<service-name> build` succeeds cleanly.

---

## 7. Kontrak Isolasi Tema (Wajib)

- Folder `src/themes/<themeId>/` adalah batas kepemilikan **seluruh pengalaman UI/UX undangan**: komposisi halaman, cover, urutan section, navigasi, tampilan galeri/RSVP/ucapan, interaksi, animasi, scroll, transisi, CSS, dan aset visual khusus tema. Tiap tema bebas memilih implementasi dan pola interaksi yang berbeda, tanpa bergantung pada implementasi tema lain. Jangan impor CSS/motion tema lain dari `app/layout.tsx`.
- `src/themes/index.tsx` hanya memuat ID tema dan kontrak secara sinkron dan menggunakan `import()` untuk memuat renderer saat dipakai. Jangan mengimpor semua renderer secara statis di halaman katalog, admin, atau editor.
- `src/themes/experience-parts.tsx` dan `src/themes/invitation-opening.tsx` boleh dibagikan hanya untuk presentasi fungsional yang dipilih; tema bebas membangun layout sendiri. Keputusan RSVP, media, kuota, dan lifecycle tidak boleh ditulis ulang di tema.
- **Sumber kebenaran tunggal adalah database, bukan tema.** `Invitation.content` menyimpan data pesanan milik pelanggan (nama mempelai, keluarga, tanggal/jam, lokasi, cerita, doa, rekening, referensi foto/video); `ThemePresentation.labels` menyimpan seluruh teks yang ditampilkan (judul, CTA, navigasi, form RSVP/ucapan, tagline jika memang diperlukan); metadata katalog, harga, dan demo juga berasal dari `ThemePresentation`. Renderer hanya membaca props tervalidasi dari lapisan data/backend.
- **Larangan label dan nilai tambahan di kode tema:** jangan menyisipkan judul, kata pengantar, slogan, nama contoh, tanggal, lokasi, teks dekoratif yang terbaca, nilai cadangan, maupun string label default di JSX/TS/JS tema. Tampilan teks hanya boleh berasal dari field data/label database yang disediakan; **jangan menciptakan label tambahan otomatis** sekadar untuk mengisi ruang desain. Jika desain membutuhkan teks baru, definisikan dan isi field-nya melalui sumber data database secara eksplisit terlebih dahulu. Jika nilainya kosong, atur presentasi kosong tanpa menambahkan kalimat substitusi dari kode. Konten demo juga berasal dari `ThemePresentation`.
- Hardcode yang diperbolehkan di tema hanya identitas teknis dan visual: ID section, nama class, nilai CSS, keyframe, pengaturan animasi, bentuk SVG/ornamen nonteks, dan pemetaan anchor. String yang tampak/terbaca oleh pengguna (termasuk `alt`, `aria-label`, teks pseudo-element `content:` yang bermakna, dan notifikasi) tetap harus bersumber dari database jika terkait undangan.
- Seed `ThemePresentation` melalui migrasi terpisah per tema baru; wajib mengisi key bersama sesuai `src/themes/presentation.ts`, dan setiap tema boleh menambah key label sendiri di JSON database tanpa mengubah kontrak tema lain. Jika data database hilang/tidak valid, tampilkan error terkelola, bukan teks bawaan yang ditanam dalam kode.
- Dekorasi CSS, ikon grafis nonteks, nama kelas, dan fungsi format data boleh berada dalam tema; mereka bukan nilai bisnis/label. Tetap patuhi `prefers-reduced-motion` dan aksesibilitas.
- **Verifikasi setiap tema baru/perubahan tema:** pastikan tidak ada dependensi CSS/renderer lintas tema; renderer hanya menerima data dari database melalui props; tidak ada label atau fallback teks di JSX maupun CSS; RSVP/ucapan tetap memakai aksi layanan bersama; dan jalankan lint, typecheck, unit test, build, serta pengujian tampilan demo/live sebelum merge.

---

## 8. Guardrails
- **Forbidden Commands:** Never execute `docker compose down -v`, `rm -rf` on root/volume paths, or `DROP DATABASE/TABLE` without explicit user approval.
- **Immutable Migrations & Secrets:** Never edit already-applied Prisma migration files and never read, hardcode, or commit real `.env` files (use `.env.example`).
