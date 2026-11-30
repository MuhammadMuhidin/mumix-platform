# Deployment VPS

Prasyarat: Git, GNU Make, Docker + Compose v2, Python 3, flock (util-linux), reverse proxy HTTPS pada network proxy.

## Fresh deploy
Baca [service-consolidation.md](service-consolidation.md) dan [SECURITY.md](../SECURITY.md). Topologi baru tidak memigrasikan empat database lama secara otomatis. Backup data yang dibutuhkan, dan lakukan reset khusus stack ini bila memang menghendaki fresh deploy. Jangan prune volume global pada host yang menjalankan aplikasi lain. Skrip menolak volume database lama berlabel project yang sama.

1. Clone `mumix-platform`. Untuk nomor WhatsApp produksi, salin `apps/wedding/.env.example` ke `apps/wedding/.env` dengan permission 0600 bila belum ada, lalu isi `ADMIN_WA` yang benar. Jangan menimpa `.env` existing.
2. Dari root, jalankan `make config PRODUCT=wedding` untuk inisialisasi dan validasi tanpa rollout, lalu `make deploy PRODUCT=wedding` untuk build, instalasi dan verifikasi internal. Jika tidak ditemukan volume atau container Wedding existing, skrip menginisialisasi `.env` bila belum ada dan menghasilkan seluruh password/token internal yang kosong atau masih berupa contoh. Nilai valid yang sudah ada dipertahankan. Periksa `ADMIN_WA` sebelum membuka layanan publik.
3. Isi kredensial admin (atau ADMIN_EMAIL dan ADMIN_PASSWORD). Jika terdapat state Wedding existing, gunakan `.env` produksi sebelumnya; deploy/update menolak secret hilang, lemah, duplikat atau konflik dengan environment shell, tanpa merotasi kredensial. Jangan gunakan fresh deploy untuk memperbaiki state produksi.
4. Reverse proxy menuju http://wedding-frontend:3000 (alias frontend dan web-frontend masih tersedia). Hanya frontend pada network proxy.
5. Verifikasi login, order, publish, upload, worker, RSVP dan seluruh tema.

## Update
make update menjalankan git pull --ff-only, build selektif berdasarkan tree Git, init database logis, migrasi Prisma dan provisioning sebelum mengganti aplikasi. Gunakan FORCE_BUILD=1 make update jika perlu build ulang; cache Docker tetap digunakan. SECURITY_GATE=1 make update menjalankan source security scans. Jangan prune image/cache setiap update. Jangan ubah password root database atau MinIO di .env saja; rotasi perlu direncanakan. Tidak ada rollback otomatis; cek kompatibilitas schema.

Migration image memakai schema `public` secara eksplisit, menjalankan `prisma migrate deploy` dan `prisma migrate status`, lalu VPS memverifikasi bahwa setiap migrasi dalam checkout tercatat selesai di database domain yang benar. Jika verifikasi gagal, deployment berhenti sebelum provisioning atau mengganti aplikasi. Untuk diagnosis tanpa mengubah data, jalankan `bash infra/deploy/database-access.sh verify media` (atau `auth`, `order`, `invitation`). Jangan membuat tabel `_prisma_migrations` manual atau menghapus volume.

MinIO dan MC dibangun dari source pin resmi pada cold build. Setelah image tersedia, update yang tidak mengubah sumber MinIO melewati build tersebut. Redis app memisahkan auth/invitation melalui ACL; Redis queue terpisah. Cek docker compose ps dan docker compose logs --tail=50 core backend worker jika ada gangguan. Jangan tampilkan secret atau menghapus volume saat troubleshooting.

Upgrade dari 10 service menghapus hanya container Media API lama berlabel project yang sama setelah build dan migrasi berhasil; volume tetap dipertahankan. Backend dan worker memakai image yang sama, tetapi worker berjalan terpisah. Cache Next.js dan Prisma dapat digunakan kembali. Atur MIGRATION_BUILD_PARALLEL=1 jika RAM terbatas (default 2).

## CPU limit
Default untuk host 4 CPU: frontend/core 1.5, backend 3, worker 2. Batas per container bukan reservasi CPU; total dapat melebihi kapasitas host. Override WEDDING_NODE_CPUS, WEDDING_BACKEND_CPUS, WEDDING_WORKER_CPUS di .env bila diperlukan. Deploy memvalidasi setiap limit terhadap jumlah CPU daemon sebelum build atau recreate. Jangan menghapus limit; sesuaikan berdasarkan pengukuran beban.

## Nama container
Nama service Compose tetap singkat (contoh `postgres`), sedangkan nama container eksplisit mengikuti `${COMPOSE_PROJECT_NAME}-<service>` tanpa suffix instance (contoh `wedding-postgres`). `docker-compose.yml` menetapkan `name: wedding` sehingga folder clone boleh bernama `mumix-wedding`. Deploy/update menolak override nama yang berbeda. Sebelum berpindah folder, verifikasi label project container lama, salin `.env` lama tanpa rotasi kredensial, dan pastikan `docker compose ps` mengenali container existing. Jangan hapus folder lama sebelum bind mount tidak lagi menunjuk ke sana. Gunakan nama project `wedding` pada VPS ini; jangan mengganti project yang sudah mempunyai volume tanpa merencanakan perpindahan data. Nama tetap tidak mendukung scaling replika untuk service yang sama. Provisioning `minio-init` berjalan sekali dengan nama `wedding-minio-init` dan dihapus otomatis setelah selesai. Gunakan `docker compose logs postgres` dan `docker compose exec postgres ...`. Pada network proxy bersama gunakan `wedding-frontend:3000`. Jangan hapus container `postgres` milik project lain.


## Production data consistency

- `make update` requires the existing canonical volume `wedding_postgres-data` and nonempty migration history in every configured database, an active admin account and nonempty theme tables. Never use fresh deploy to work around a missing production database. A conflicting running stack or network alias blocks deployment; inspect and resolve it manually. Alternate volumes are not deleted or merged.
- The host-level lock `/run/lock/wedding-deploy.lock` serializes this script across checkouts on the same host. Use the same deployment user and local Docker daemon. Build completes before intentional downtime; frontend, core, backend and worker are stopped during update migrations. No automatic rollback or volume deletion.
- Compare pre/post migration theme price, crossed-out price, version, availability and protected business row counts. Existing settings must be identical and new theme IDs must match in both databases and start inactive. A deliberate business-data migration needs a separately reviewed guard policy. On failure the release stops; inspect the printed private snapshot directory and database state before retrying. These snapshots contain counts and theme settings only, not a database backup. The guard cannot identify which of two already-initialized databases contains the original production data.
- On the first upgrade introducing this guard, pull the release with `git pull --ff-only` before invoking `make update` so the new shell script is loaded from the beginning. Subsequent updates use the guard already present in the checkout.
- Before restarting frontend ingress the catalog API smoke test exercises the internal service credential. For login diagnosis correlate request IDs from frontend and backend logs; internal order authorization failures are not user-session failures. Do not log tokens. The reverse proxy should target only `wedding-frontend:3000`.

### Reset password admin produksi

Setelah rilis yang mendukung reset terpasang, jalankan dari root monorepo `make reset-password PRODUCT=wedding` pada terminal privat. Masukkan email/username admin aktif, password baru, dan ulangi password. Password dikirim melalui stdin, bukan argumen; sesi lama dicabut. Target ini tidak membuat akun, mengaktifkan akun nonaktif, atau mereset akun pelanggan. `make admin` tetap hanya bootstrap. Jika checkout belum cocok dengan rilis, jalankan update produk terlebih dahulu.
