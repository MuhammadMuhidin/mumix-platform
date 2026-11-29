# Arsitektur

## Keputusan dasar
Modular monolith, Next.js App Router + TypeScript strict, PostgreSQL + Prisma, private S3-compatible storage (MinIO), Docker Compose single VPS + reverse proxy HTTPS. Pin versi yang didukung dan diuji, lockfile wajib. Jangan copy stack Supabase/Cloudflare R2 dari referensi. Aplikasi independen dari Mumix Wedding/Edu/core; tidak berbagi database bisnis, volume, credential atau deployment. Tidak ada SSO lintas produk pada baseline. Integrasi MUMIX berupa link konfigurasi; jangan ubah repo lain.

## Boundary
- app: route/page/controller tipis, server-only authorization, DTO.
- modules: `auth`, `customer-admin`, `tenant`, `subscription`, `finance` (member, billing, ledger, payment, proof, receipt, reconciliation), `transparency`, `report`, dan `audit`.
- shared: validation, money/date, error, db transaction context, storage abstraction, observability. Hindari shared dumping ground.
- Dependency: UI/controller -> application service -> domain rules/repository ports -> infrastructure. Jangan saling menulis tabel domain lewat controller; payment orchestrates ledger dalam satu transaction context. Domain calculation murni diuji terpisah. Jangan expose Prisma models langsung ke browser.

Struktur produk: `src/app`, `src/modules`, `src/shared`, `prisma/migrations`, `tests/`, `infra/`, `docs/`, `Dockerfile`, `docker-compose.yml` dan `Makefile`. Orkestrasi CI platform berada di `../../.github/workflows/platform-ci.yml`.

## Routing dan namespace
| Route | Boundary |
|---|---|
| /, /login | public landing/login |
| /admin/* | ADMIN |
| /dashboard/* | CUSTOMER |
| /member/[slug]/* | public projection, slug resolution |
| /api/auth/* | auth endpoints |
| /api/admin/* | ADMIN service |
| /api/customer/* | CUSTOMER service, tenant derived from session |
| /api/public/[slug]/* | anonymous read allowlist; narrowly scoped proof submit |
| /api/health/* | minimal liveness, restricted readiness details |

Tidak ada /[slug] root catch-all. Namespace /member bukan role atau auth boundary. Implement route guard untuk UX dan guard di setiap server action/handler/repository untuk keamanan. Slug resolver bukan authorization privat. Reserved slug registry terpusat, termasuk subroute sistem kini/masa depan; test benturan. Konsisten route canonical lowercase, jangan accept encoded separators, path traversal atau unicode lookalike. Normalize sekali dengan aturan eksplisit; database unique/check dan constraint canonical.

## Data flow dan tenancy
Request -> verify session -> role + account + entitlement -> tenant derived from verified identity -> transaction-local tenant context -> RLS + explicit query filter -> domain service -> allowlisted DTO.
Public: slug registry minimal (ID/status, tidak memberi data privat) -> verify published/active -> tenant context untuk public projection -> DTO allowlist. Gunakan DB role terbatas untuk resolver/admin metadata; jangan beri role public akses arbitrer ke ledger. Tidak gunakan global mutable tenant context. Semua raw SQL parameterized.
Tenant data ID immutable. Query, object paths, background work, cache keys dan export scoped tenant. Baseline cache privat no-store; public juga no-store sampai invalidation/visibility benar-benar teruji.

## Infrastruktur dan operasional
- Reverse proxy TLS; hanya app/proxy yang diekspos. Postgres, MinIO admin/API pada network privat; signed upload/download melalui aplikasi atau endpoint terbatas yang tervalidasi. Non-root app, read-only FS bila memungkinkan, health check tanpa data/secret.
- Pisahkan DB migrator dan runtime roles, env/secrets dev/staging/prod, database/storage per environment, persistent named volumes terisolasi dengan project name jelas. Tidak ada host-wide prune/reset. Gunakan resource limits yang cocok VPS, bukan angka hardcoded.
- CI PR: install frozen lockfile, lint/typecheck, unit/integration/E2E, build, security scan. Least privilege workflows; pin actions, jangan expose secret pada PR fork. Deploy eksplisit setelah review, concurrency lock, image immutable tag/digest, migration terkontrol, health check dan rollback yang mempertimbangkan kompatibilitas schema.
- Makefile produk menyediakan dev/test/build/deploy/update/backup/restore; operasi produksi mengikuti runbook. Bootstrap/admin reset command harus aman. Backup DB dan objek privat lokal sebagai default sebelum migrasi, off-site GPG/SFTP opsional; gunakan media terenkripsi dan restore drill pada environment terpisah. Backup lokal tidak melindungi kehilangan VPS. RPO/RTO disetujui sebelum launch; jangan klaim backup valid hanya dari exit code.
- Structured logs request ID, latensi, error rate, storage/database health, tanpa PII/secret. Audit domain berbeda dari log operasional. Alert untuk error, disk, failed login, backup failure. Jangan tambah worker/Redis sampai beban atau kebutuhan reliabilitas membuktikan perlu; job sederhana dapat memakai PostgreSQL dengan lock/idempotency.

## Perubahan arsitektur
Keputusan besar dicatat ADR (konteks, alternatif, tradeoff, migration/rollback, approval). Jangan freeze versi library selamanya; lakukan review dependency rutin. Infrastruktur terpisah per environment adalah default, bukan DB per customer. Target security ASVS Level 2 dengan bukti, bukan sertifikasi otomatis.
