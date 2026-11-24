# Deployment VPS

**Prasyarat:** Git, GNU Make, Docker + Compose v2, Python 3, `flock` (util-linux), domain HTTPS dan reverse proxy di network Docker `proxy`.

## Instalasi pertama

1. Clone repo, jalankan `make deploy`. Jika `.env` belum ada, skrip menyalin `.env.example` secara privat lalu berhenti.
2. Isi seluruh kredensial PostgreSQL/MinIO, token berbeda (≥32 karakter) untuk `ORDER_STATUS_SYNC_TOKEN` dan `MEDIA_DELIVERY_TOKEN`, serta `ADMIN_WA`. Jangan gunakan password/token contoh.
3. Pastikan migrasi `ThemePresentation` di `invitation-db` dan `ThemeAvailability` di `order-db` telah berjalan untuk keenam ID awal. Tidak ada pengaturan ID tema di `.env`; order-service membaca ID dan status aktif langsung dari database.
4. Ulangi `make deploy`. Masukkan email/sandi Admin (12–128 karakter); untuk noninteraktif gunakan `ADMIN_EMAIL` dan `ADMIN_PASSWORD`. Akun Admin aktif yang sudah ada tidak direset.
5. Arahkan reverse proxy HTTPS ke `http://web-frontend:3000` melalui network `proxy`. Panel Admin: `/admin`.

## Update dan tema baru

`make update` melakukan `git pull --ff-only`, build image, menjalankan migrasi **sebelum** mengganti container, lalu menunggu healthcheck. Bila migrasi gagal, penggantian aplikasi dibatalkan. Jaga kompatibilitas migrasi dengan versi aplikasi yang masih berjalan.

Tema baru membutuhkan renderer/CSS/motion independen, ID pada registry frontend, migrasi tambah-data `ThemePresentation` (metadata, seluruh label, demo) di `invitation-db`, dan `ThemeAvailability` di `order-db`. Registrasi awal **nonaktif**; setelah rilis dan migrasi, verifikasi renderer, demo, serta kontrak sebelum Admin mengaktifkan tema. Keenam ID lama tetap mempertahankan status saat migrasi default baru diterapkan. Jangan menanam fallback teks dalam kode. Uji `/demo/<themeId>` dan undangan `LIVE` sebelum/sesudah rilis. Untuk aturan lengkap lihat [AGENTS.md](../AGENTS.md).

## Security hardening

Baca [SECURITY.md](../SECURITY.md) sebelum deploy. `make deploy` dan `make update` membuat kredensial Redis dan akun runtime baru secara otomatis, jika belum diset. Secret lama tidak dirotasi otomatis. Password database dan root MinIO minimal 16 karakter, token internal serta password runtime/Redis minimal 32 karakter, semuanya berbeda dan URL-safe. Jangan mengubah password PostgreSQL/MinIO pada .env saja apabila volume lama sudah diinisialisasi; lakukan rotasi akun aktual secara terencana.

Deployment menyiapkan database/migration dengan kredensial bootstrap, membatasi role runtime, lalu menyediakan user MinIO untuk bucket wedding-media. Redis lama dipertahankan untuk antrean media; pengguna harus login ulang karena sesi pindah ke auth-redis. Database dan media tidak dihapus. Pastikan reverse proxy tetap berada pada network proxy dan menyediakan HTTPS. Jangan aktifkan TRUST_INGRESS_REAL_IP kecuali ingress selalu menimpa X-Real-IP dari alamat klien; untuk Invitation Service atur INVITATION_TRUST_PROXY ke alamat/CIDR BFF tepercaya. Jangan mengekspos backend.

Sebelum update, jalankan `make security` dan CI; gunakan `SECURITY_GATE=1 make update` untuk mewajibkan source scans sebelum build. `make security-container` memeriksa image stack yang berjalan; `make security-dast` melakukan passive scan pada staging. Verifikasi login admin/pelanggan, logout, upload, publish, RSVP, dan expire setelah update. Bila migrasi schema sudah berjalan, jangan rollback image/commit secara buta: pastikan kompatibilitas schema terlebih dahulu.

### Selective image builds

VPS tags application images using the committed Git tree of each build context. A normal update builds only missing source-revision images; database migration images are keyed by Prisma schema/migrations, package lock, config, and migration Dockerfile. Media API and worker use one image but remain independent containers. Existing images are retained for rollback; clean old images deliberately after successful releases and do not prune persistent volumes. Use `FORCE_BUILD=1 make update` to rerun all image builds (Docker layer cache still applies). CI still builds the whole stack. This phase does not rename services or migrate any database/Redis volume.

### MinIO Client provisioning image

`minio-init` dibangun lokal dari source resmi `minio/mc` pada release `RELEASE.2025-08-13T08-35-41Z`, dengan verifikasi commit `7394ce0dd2a80935aded936b09fa12cbb3cb8096`. VPS dan CI tidak perlu menarik image `quay.io/minio/mc`. Deployment membangun client sebelum menjalankan provisioning bucket dan akun runtime. Tidak ada perubahan pada volume atau data MinIO. Jika build gagal, periksa akses GitHub dan Go module proxy; jangan mengganti akun runtime dengan root.

### Redis authentication healthcheck

Redis reads its password from the container environment through `infra/redis/runtime.sh`, not from a Compose-interpolated shell command. A healthy instance must reject an unauthenticated PING and return PONG with its configured password. If media-worker is unhealthy with a queue ReplyError, check `docker compose ps`, `docker compose logs --tail=50 media-worker media-service`, and `docker compose exec -T redis sh /usr/local/bin/wedding-redis.sh health`. Do not print credentials or remove Redis volumes. Queue logs now include a safe error category, e.g. WRONGPASS, NOAUTH or AUTH_NOT_CONFIGURED.
