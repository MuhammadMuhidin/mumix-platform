# Rencana migrasi, verifikasi, dan rollback

[Audit Phase 0](phase-0-audit.md) menetapkan titik awal dan blocker. Setiap fase memakai PR sendiri dan review pemilik. Fase berurutan dapat memakai PR bertumpuk dengan base PR sebelumnya agar diff tetap fokus. Sesudah review dan merge yang disetujui pemilik, arahkan ulang base PR berikutnya ke `main`. Gunakan merge commit untuk impor sejarah. Cutover production memerlukan persetujuan eksplisit.

## Phase 1 — Konsolidasi Git

1. Ambil ulang ref sumber dan cocokkan dengan SHA audit. Jika ada drift, ulangi audit dan baseline yang relevan sebelum memilih SHA baru. Pertahankan sumber read-only. Jaga tujuan privat dan periksa izin akses serta histori sebelum impor.
2. Impor exact source tree di `apps/landing`, `apps/wedding`, dan `apps/cash` dengan commit sumber sebagai parent. Gunakan operasi Git yang mempertahankan object dan ancestry asli. Simpan branch/tag non-ancestor dengan namespace produk jika ditemukan.
3. Buktikan `git merge-base --is-ancestor <source-sha> <platform-head>` untuk ketiganya dan bandingkan `git rev-parse <source-sha>^{tree}` dengan `git rev-parse <import-commit>:apps/<product>`. Simpan bukti commit impor sebelum perubahan path. Setelah penyesuaian, review diff per produk. Blob source runtime, UI, API, auth, tes, migrasi dan skema harus tetap identik pada perpindahan murni.
4. Pertahankan root kerja aplikasi untuk Compose, package manager, build context, `.dockerignore`, lockfile dan runbook. Wedding perlu scope `git archive` ke tree produk dan path fingerprint ke subtree produk, dengan clean-input guards dan host lock tetap berlaku. Cash perlu uji konsistensi clean-input guard, tag/digest rilis dan operator. Validasi workflow aktif dari `.github/workflows/` di root sebelum kandidat penerimaan.
5. Root menampung `AGENTS.md`, `README.md`, `Makefile`, `infra/docker`, `infra/compose`, `infra/deploy`, `docs` dan `.github/workflows` sesuai fase. Gunakan `packages/` saat ada pemakai dan kontrak nyata. Produk baru membutuhkan root, entry point, pola change detection, identitas Compose, dan penyimpanan terisolasi sendiri.

## Phase 2 — Dependensi dan image

| Kandidat | Keputusan yang harus diuji |
| --- | --- |
| Node `24-bookworm-slim` Wedding dan stage build/operator Cash | Cocokkan digest yang benar-benar dipakai pada arsitektur target. Uji Node, OS, OpenSSL dan Prisma, native modules, media, build, runtime user dan health. Pin digest bersama jika kompatibel. Catat penyimpangan bila tidak kompatibel. |
| Landing Node `24-alpine` serta Nginx `stable-alpine` | Pertahankan build musl dan runtime Nginx. Rekam resolusi transitif yang dipercaya sebelum membuat lockfile, lalu bandingkan artefak build. |
| Cash runtime Chainguard dan runtime Wedding | Pertahankan user, read-only filesystem, capabilities, native tooling, serta binary dan file runtime yang diperlukan. Kurangi build duplikat melalui stage/cache kompatibel. Backend/worker Wedding sudah berbagi image. |
| PostgreSQL, MinIO, Redis, ClamAV | Pertahankan PostgreSQL 16 Alpine dan MinIO/MC dari source untuk Wedding, PostgreSQL 17 Bookworm dan Coollabs MinIO serta ClamAV untuk Cash. Pertahankan format penyimpanan dan Redis khusus Wedding. |
| npm dan pnpm | Standarkan toolchain dan instalasi reproducible per produk. Pertahankan dua lockfile npm Cash dan enam pnpm Wedding. Jangan ubah versi package untuk konsolidasi. |

## Phase 3 — Orkestrasi dan operasi

- Delegasikan build, config, status, deploy, update, restart dan rollback ke root produk dengan mode env/project yang sudah dipakai. Pertahankan pemeriksaan, host lock dan resume behavior. Pastikan perubahan root `HEAD` karena produk lain tidak memicu build atau restart produk ini.
- Bandingkan `docker compose config` yang disanitasi untuk setiap mode. Cocokkan bind mount, project, volume, container, alias, jaringan, port, routing, healthcheck, hardening, limit dan logging. Pertahankan mekanisme provisioning serta lokasi state dan credential. Nama DNS dependency dan upstream ingress harus tetap unik.
- Sebelum percobaan operasi, cocokkan label Compose, identitas image, volume/mount, network dan role serta histori migration. Simpan metadata dan fingerprint yang aman. Jalankan rehearsal dengan fixture dan backup representatif yang diotorisasi dan diisolasi. Cutover harus berhenti bila volume yang dipakai kosong atau identitasnya berbeda.
- Pertahankan pasangan runtime/operator Cash, image ID, manifest schema, app origin, state dan checksum release archive. Uji restore drill dan rollback history. Pastikan operator Wedding bisa memakai guard snapshot dan image sehat sebelum cutover.

## Phase 4 — CI/CD

- Deteksi perubahan produk dari root `.github/workflows/`, termasuk metadata shared dan file root yang dipakai tiap produk. Diff PR memakai merge base. Diff push memakai before/after dan fallback aman untuk ref hilang atau riwayat pendek. Uji skenario beberapa produk, rename, deletion, docs-only, shared infra dan manual dispatch. Pertahankan status check untuk ruleset serta status gagal saat gate gagal.
- Landing mempertahankan Astro build, unit, Nginx config, health, aset dan redirect ber-query. Wedding mempertahankan lima matrix service (typecheck, lint, Vitest, knip, build), infra checks, Docker preflight, backend/worker image check, migration offline, least privilege, Redis ACL, state guard, E2E, Gitleaks, Semgrep dan Trivy. Cash mempertahankan `npm ci`/audit, lint, typecheck, unit, integration PostgreSQL, security suites, E2E, build, bootstrap sintetis, backup/restore drill, secret/image scan dan paket rilis dari manual dispatch `main` dengan checksum dan pasangan image.
- Kaitkan cache ke produk, OS/arch, alat, lockfile dan target. Bagikan layer base yang kompatibel. Hindari cache fixture data dan kredensial. Ganti pembersihan builder global Wedding dengan kapasitas runner atau cache yang dibatasi. Uji bahwa perubahan Cash hanya memicu job Cash, kecuali ada perubahan dependency bersama yang terverifikasi. Isolasi job dan approval production per produk.

## Phase 5 — Matriks regresi

Gunakan commit sumber dan kandidat yang dipatok di dua environment terisolasi. Untuk Wedding dengan nama jaringan hardcoded, gunakan daemon terpisah. Pertahankan input fixture, versi alat, digest, timezone, ukuran viewport dan konfigurasi yang sama. Simpan hasil eksekusi, skip, response metadata dan screenshot/diff yang disanitasi.

| Cakupan | Landing | Wedding | Cash |
| --- | --- | --- | --- |
| UI dan aksesibilitas | Portal/ilustrasi, mobile 390, desktop 1440, keyboard/reduced motion | Katalog/cart, login, demo semua tema, admin/dashboard/review/LIVE/EXPIRED, fokus galeri dan responsif | Landing/login, admin, dashboard, reports/settings/transparansi, portal, unggah, ekspor dan responsif/a11y |
| Routing/API | Root/health/static, 404 aset, 308 legacy/query dan header | Seluruh rute inventory/BFF/server actions, status, error, payload, header, filename dan binary | Seluruh metode inventory, payload/error, content type, download dan readiness |
| Autentikasi/isolasi | N/A | Admin/pelanggan, login/logout/revoke, cookie flags, reset/deactivate, throttle dan denial antarorder | Login/redeem/rotate/logout, CSRF, cookie flags, suspend/subscription, role/tenant denial dan DTO publik |
| Workflow dan media | Tautan domain | Keranjang/WA, order, review, publish, RSVP, ucapan, ekspor, expiry, upload/worker/unduh preview dan publik | Onboarding, ledger/settlement/reversal, iuran, bukti privat/scan, laporan, ekspor, rekonsiliasi |
| Data | N/A | Hash 24 SQL, empat histori, negatif antar role/ACL Redis, bucket, theme prices/status, row counts | Hash 10 SQL/manifest, RLS/roles/histori, fingerprint ledger/tenant, checksum objek dan backup/restore |
| Operasi/keamanan | Docker build/health dan rollback | DNS, limits, security scans, restart terisolasi dan rollback image | Hardening, scan, identitas tag/digest, loopback/NPM, drill, restart terisolasi dan rollback state guard |

Jalankan tiga produk bersama pada staging dengan topologi ingress target. Uji restart/update/rollback satu produk dan catat container ID, health, volume identity dan state dua produk lain. Bandingkan DDL, checksum dan isi `_prisma_migrations`, row count, fingerprint data terlindungi dan akses lintas produk. Pertahankan tes sumber, dan catat failure sumber secara terpisah.

## Phase 6 — Penerimaan

Setiap produk memerlukan seluruh baris matriks, review produk/ops/QA, catatan gap dan runbook yang sudah dilatih. Terima hanya setelah bukti menunjukkan kesetaraan logic, skema, UI, API dan auth, tanpa regresi baru, isolasi terbukti dan rollback teruji. Simpan source SHA, commit kandidat, image digest dan hasil pemeriksaan. Production deploy memerlukan persetujuan eksplisit.

## Runbook rollback

1. **Sebelum change.** Rekam routing/alias, project, volume dan mount, commit/image/digest rilis sehat, readiness serta bukti backup/restore. Pertahankan checkout, image, state dan secret store yang dapat digunakan. Gunakan satu penulis per produk pada data production.
2. **Batas berhenti.** Batalkan rollout jika DNS ambigu, volume berbeda, history/skema/role tidak cocok, readiness gagal atau data existing berbeda. Cegah writer tambahan sampai identitas data jelas. Simpan bukti tanpa mengekspos credential atau melakukan mutasi data.
3. **Landing.** Kembalikan image sebelumnya di project `mumix` dengan alias `mumix-frontend`/`store-frontend` dan konfigurasi ingress saat cutover dimulai. Uji health, aset, header, tautan dan redirect legacy.
4. **Wedding.** Pakai checkout/image sehat sebelumnya untuk frontend/core/backend/worker, project `wedding`, mount asli dan image yang kompatibel dengan empat histori. Pertahankan PostgreSQL, Redis, MinIO dan kredensial. Verifikasi katalog, login, LIVE, media dan guard sebelum membuka traffic. Hentikan rollback biner saat histori tidak kompatibel. Pemulihan data memakai rehearsal dan persetujuan terpisah.
5. **Cash.** Jalankan `make rollback` dari checkout yang kompatibel dengan `/var/lib/mumix-cash/cash`. Cocokkan image ID, schema history, operator/runtime dan konfigurasi. Bila histori berbeda, pertahankan maintenance dan gunakan perbaikan maju yang ditinjau atau restore terisolasi dengan rekonsiliasi transaksi sebelum cutover baru. Verifikasi login, health, ledger dan akses bukti.
6. **Git/CI.** PR yang belum merge dapat ditutup. Bila sudah masuk `main`, gunakan PR revert yang direview dan hentikan promotion rilis terdampak. Revert Git dan rollback runtime adalah tindakan terpisah. Hindari force-push, penghapusan volume, restore ke volume aktif dan prune global.
