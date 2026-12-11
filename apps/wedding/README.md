# MUMIX Wedding

SaaS B2C undangan pernikahan. Domain https://wedding.mumix.biz.id. [AGENTS](AGENTS.md) berisi aturan engineering wajib, termasuk desain, animasi dan kualitas tema. Kode, konfigurasi, migrasi, dan tes adalah sumber implementasi; status produksi atau aktivasi tema memerlukan bukti dari deployment/database, bukan keberadaan renderer.

## Panduan
- [Aturan Bisnis — Wedding Invitation Store (B2C)](#aturan-bisnis--wedding-invitation-store-b2c)
- [Topologi service Wedding](#topologi-service-wedding)
- [Security baseline](#security-baseline)
- [Deployment VPS](#deployment-vps)
- [Invitation Service](#invitation-service)
- [Media Service dan Worker](#media-service-dan-worker)
- [Order Service](#order-service)
- [Web Frontend](#web-frontend)
- [Aset foto undangan DEMO — pasangan Indonesia berhijab](#aset-foto-undangan-demo--pasangan-indonesia-berhijab)
- [Video bersama DEMO](#video-bersama-demo)
- [Sampul DEMO Minangkabau](#sampul-demo-minangkabau)
- [Minangkala — renderer dan verifikasi](#minangkala--renderer-dan-verifikasi)
- [Postmark — renderer dan verifikasi](#postmark--renderer-dan-verifikasi)
- [Singgasana Minang — Fully Animated Royal Heritage](#singgasana-minang--fully-animated-royal-heritage)
- [Surat Cinta Klasik](#surat-cinta-klasik)
- [Playwright E2E](#playwright-e2e)

## Aturan Bisnis — Wedding Invitation Store (B2C)

### Peran dan akses

| Aktor | Boleh | Tidak boleh |
| --- | --- | --- |
| Pengunjung | Melihat koleksi, keranjang lokal, checkout `wa.me`, membaca undangan `LIVE`, mengirim RSVP/ucapan. | Mengakses panel Admin/pelanggan atau undangan `ASSIGNED`/`EXPIRED`. |
| Pelanggan | Login akun dari Admin; mempunyai banyak pesanan; isi konten/slug dan kelola media saat `ASSIGNED`, review privat, publish, lihat riwayat RSVP/ucapan. | Membuat pesanan/menetapkan tema sendiri, mengubah konten, slug atau media `LIVE`, mengaktifkan ulang `EXPIRED`. |
| Admin | Buat/aktif/nonaktifkan pelanggan, reset sandi, tetapkan tema/pesanan, mengatur harga dan status tema, memantau, Manual Expire. | Mengedit konten/media pelanggan, mengubah pesanan `LIVE`, menonaktifkan tema dengan Draf/LIVE, atau mem-publish undangan pelanggan. |

### Alur B2C

1. **Pengunjung:** pilih tema yang aktif dari registry yang tersedia; nama/kategori/deskripsi/harga berasal dari `ThemePresentation`. Keranjang menyimpan ID tema di browser dan membuang ID yang tidak terdaftar. Checkout membuka `https://wa.me/<ADMIN_WA>?text=...`; **tidak membuat transaksi/pesanan di database**.
2. **Admin:** verifikasi pembayaran secara manual melalui komunikasi WhatsApp, buat akun pelanggan, lalu buat satu atau lebih order dengan `customerId` dan `themeId` valid. Masing-masing order terpisah (`ASSIGNED`), memiliki data, media, dan slug sendiri.
3. **Pelanggan:** masuk `/dashboard`, isi nama kedua mempelai/orang tua, acara, lokasi, cerita, hadiah, media, serta slug unik; simpan dan review dengan data sebenarnya, lalu konfirmasi publikasi setelah data wajib lengkap dan media siap; setelah LIVE seluruh data terkunci. Order yang `LIVE` tidak lagi tampil pada daftar pending Admin. Pelanggan dapat memasukkan nama tamu (1–60 karakter) dan mengonfirmasi pembagian undangan melalui WhatsApp; tautan memakai `?to=` yang dienkode, kontak dipilih di WhatsApp, dan pengiriman tetap manual. Tidak ada penyimpanan nama tamu atau perubahan data undangan akibat pembagian.
4. **Tamu:** buka `/{slug}?to=...`; nilai `to` dibersihkan, dibatasi 60 karakter, dan memakai teks default dari database. RSVP (`HADIR` dengan 1–10 tamu atau `TIDAK_HADIR` dengan 0) dan ucapan disimpan di `invitation-db`; pelanggan dapat melihat ringkasan dan rinciannya.
5. **Admin:** masa aktif produk adalah satu bulan sejak undangan diterbitkan (`LIVE`). Admin mengakhiri masa aktif melalui Manual Expire; penjadwalan kedaluwarsa otomatis belum diimplementasikan. Panel Pantau Undangan menampilkan waktu LIVE, akhir masa aktif satu bulan kalender (tanggal dijepit ke akhir bulan bila diperlukan) dan sisa hari berdasarkan tanggal WIB: hijau H-20 atau lebih, kuning H-19 hingga H-1, merah sejak hari H atau setelah Manual Expire. Badge informatif, bukan perubahan status otomatis. Manual Expire mengunci undangan permanen. Backend public mengembalikan `410 Gone`; frontend menampilkan halaman kedaluwarsa. Edit konten, pengiriman tamu, dan media setelah `EXPIRED` ditolak.

### Status dan konkurensi

| Perubahan | Pelaku | Syarat/akibat |
| --- | --- | --- |
| Baru → `ASSIGNED` | Admin | Akun aktif, `themeId` terdaftar dan aktif pada `order-db.ThemeAvailability` (dicek atomik saat insert; tidak memakai ENV). |
| `ASSIGNED` → `LIVE` | Pelanggan | Konten memenuhi `themeContent`; slug unik/valid; `publishedAt` dicatat; hilang dari pending Admin. |
| `LIVE` → `EXPIRED` | Admin | Manual Expire; hapus cache; tutup akses publik dan seluruh mutasi. |
| `EXPIRED` → — | — | Terminal; memerlukan order baru untuk undangan baru. |

Semua mutasi menggunakan pemeriksaan versi dan transaksi untuk mencegah benturan simpan, publish, expire, dan RSVP. Konflik menghasilkan `409`; kedaluwarsa `410`. Keunikan slug dijamin constraint PostgreSQL; pemeriksaan UI hanya informatif. Nonaktifnya akun pelanggan mencabut sesi, **bukan** otomatis mematikan undangan LIVE.

### Batasan konten, media, dan slug

- Sebelum publish, kedua nama mempelai, keempat nama orang tua, dan detail acara utama wajib lengkap; acara kedua opsional, diabaikan jika semua kolom kosong (termasuk spasi), dan wajib lengkap hanya bila diisi; informasi rekening jika mulai diisi wajib lengkap. Skema aktual: `services/web-frontend/src/themes/contract.ts`.
- Media per order: maksimal **13 foto** JPG/PNG/WebP @ **5 MiB**, **1 MP4** @ **50 MiB**. Reservasi `PENDING` ikut dihitung secara transaksional, sehingga upload paralel tidak melewati kuota. Media terlampir tidak dapat dihapus langsung; penggantian jenis yang sama hanya pada `ASSIGNED` menjaga ID logis serta file lama hingga seluruh varian baru selesai diproses, kemudian menandai file lama `ORPHANED`. Mutasi konten dan media ditolak saat `LIVE` maupun `EXPIRED`; RSVP dan ucapan tetap aktif saat LIVE. Editor membedakan sampul, kedua potret, hingga sepuluh foto galeri dan satu video; foto lama tidak dihapus saat migrasi. Review dashboard hanya dapat diakses pemilik pesanan ASSIGNED, memakai renderer yang sama dengan LIVE dan tidak menyimpan respons tamu. Publikasi memeriksa versi dan revisi media di bawah lock media per order.
- Slug: huruf kecil/angka/tanda hubung tanpa pengulangan, panjang **3–60**, unik di `Invitation.slug`. Daftar reservasi: `admin`, `login`, `register`, `dashboard`, `cart`, `checkout`, `template`, `collections`, `demo`, `api`, `assets`, `static`, `_next`, `health`, `expired`, `404`, `500`, `robots.txt`, `sitemap.xml`.
- Redis menyimpan satu payload per `inv:{slug}`, terlepas dari `?to=` atau `utm_*`; publikasi dan expiry menginvalidasinya.

### Data vs. tampilan tema

`Invitation.content` (PostgreSQL `invitation-db`) adalah sumber data pesanan. Semua label, judul, navigasi, tombol, teks alternatif, metadata/harga koleksi, serta demo (`demoContent`, `demoMedia`, `demoWishes`) berasal dari `ThemePresentation` per `themeId`. **Tema hanya mengatur UI/UX, CSS, dan animasi secara terisolasi:** tidak boleh membuat teks/label/fallback hardcode maupun menduplikasi bisnis, akses, RSVP, atau lifecycle. Demo tidak menulis RSVP/ucapan produksi. Tema baru memerlukan registry frontend dan migrasi kedua database (`ThemePresentation`, `ThemeAvailability`) sebelum ditayangkan. Status awal nonaktif, tanpa perubahan ENV.

### Pengelolaan data tema oleh Admin

- Menu `/admin?panel=data-tema` mengatur `price` (harga tampil) dan `originalPrice` (harga coret) melalui invitation-service. Validasi API dan constraint database mewajibkan `originalPrice > price >= 0`. Update menggunakan `expectedVersion`.
- Status aktif/nonaktif berada di `order-db.ThemeAvailability`. Transaksi penetapan pesanan memegang `FOR SHARE` pada tema, sedangkan penonaktifan memegang `FOR UPDATE` serta memblokir bila terdapat pesanan Draf (`ASSIGNED`) atau LIVE. Operasi ini serial dan aman dari race.
- Tema nonaktif tidak tampil dalam katalog/keranjang atau demo dan tidak menerima pesanan baru, namun undangan LIVE dan riwayat tetap dapat dibaca. Tema baru wajib didaftarkan ke `ThemePresentation` dan `ThemeAvailability` melalui migrasi serta registry frontend; status awal nonaktif dan hanya diaktifkan setelah demo/renderer tervalidasi.
- Harga tampil di katalog adalah harga all-in untuk seluruh fitur selama masa aktif satu bulan, tanpa biaya tambahan. Pembayaran tetap diverifikasi manual melalui WhatsApp. Perubahan harga tidak menagih ulang pesanan yang sudah ada.

- Setiap acara dapat menyimpan `mapsUrl` opsional berupa tautan HTTPS Google Maps. Undangan DEMO/LIVE merender tombol lokasi per acara hanya jika tautan tersedia; label tombol berasal dari `ThemePresentation.labels.mapsButton`.

### Siklus kata sandi akun

Ikuti [siklus kata sandi platform](../../README.md#siklus-kata-sandi-akun).

### Pustaka musik

- Admin mengunggah MP3 melalui **Pustaka Musik** (`/admin?panel=musik`), mengisi sumber dan izin penggunaan, lalu mendengarkan draf sebelum mengaktifkannya. Batas unggahan 5 MiB dan lima menit. Media API mengonversi audio dan menyimpan versi hasil olahan di MinIO privat. Katalog berada di `invitation-db` dan menggunakan penyimpanan bersama untuk seluruh tema dan pesanan. Durasi diperiksa dari sampel audio yang didekode, dengan output sementara yang dibatasi. Unggahan yang gagal validasi dihapus dari katalog dan metadata bila tidak direferensikan; migrasi membersihkan record `REJECTED` lama yang tidak memiliki referensi. Gangguan pemrosesan, timeout, scanner atau storage mempertahankan `PENDING` untuk percobaan ulang berkas yang sama. Log Media API mencatat tahap pemrosesan dan diagnostik terbatas tanpa mengirim detail internal ke pengguna.
- Di **Data Tema**, Admin bisa menetapkan satu trek aktif untuk DEMO. Pelanggan memilih satu trek aktif dari katalog atau **Tanpa musik** di editor. REVIEW memakai pilihan draf. Publikasi menyimpan versi trek bersama undangan. Draf lama tanpa musik tetap bisa disimpan dan diterbitkan.
- Arsip menghentikan pemilihan baru. Lepaskan trek dari DEMO sebelum mengarsipkannya. Undangan LIVE tetap bisa memutar trek yang diarsipkan. **Blokir pemutaran** menghentikan permintaan audio baru untuk trek yang izinnya dicabut. Katalog mempertahankan versi lama beserta berkasnya.
- Audio dikirim lewat BFF dengan pemeriksaan status per permintaan. Manual Expire menutup akses audio undangan tersebut. Penyimpanan MinIO dan referensi historis tetap tersedia bagi sistem.

## Topologi service Wedding

Compose mendefinisikan frontend, backend, core, worker, postgres, redis-app, redis-queue, minio, storage-init. Delapan service reguler dan satu provisioning. Backend mengemas order, invitation dan Media API dengan tiga proses Node yang disupervisi (4002, 4003, 4004). Worker memakai image backend yang sama tetapi berjalan independen dengan network serta limit resource sendiri (4005). Source package, lockfile dan Prisma history tetap terpisah. PostgreSQL satu cluster dengan empat database dan role terpisah. Redis aplikasi memakai ACL; queue tetap independen.

### Kompatibilitas deployment existing
Upgrade dari topologi 10 service mempertahankan volume PostgreSQL, Redis, dan MinIO. Setelah build, migrasi, dan provisioning sukses, skrip menghentikan dan menghapus hanya container Media API lama dengan label project yang sama sebelum mengaktifkan backend baru. Ada potensi downtime singkat. Empat volume PostgreSQL legacy dari topologi 15 service tidak dimigrasikan otomatis; skrip tetap menolak volume tersebut. Tidak ada penghapusan volume atau global prune.

### Build
Tiga target image aplikasi (frontend, core, backend), tiga target data (PostgreSQL 16, Redis 7, MinIO), empat target migrasi. Worker berbagi image backend, kedua Redis berbagi image Redis, dan MinIO Init berbagi image MinIO yang sama dengan Cash/Booking sebagai acuan base. Build Node 24 memakai digest yang sama dengan Cash/Booking; runtime frontend/core memakai Chainguard glibc-dynamic, backend/worker Wolfi dengan FFmpeg, operator migrasi Wolfi dengan OpenSSL 3. Image migrasi mengunduh Prisma schema engine saat build, menyimpan pada path eksplisit PRISMA_SCHEMA_ENGINE_BINARY dan menguji migrate diff secara offline sebagai UID 65532. Build migrasi berjalan maksimal dua bersamaan (MIGRATION_BUILD_PARALLEL=1 pada VPS dengan RAM terbatas, sampai 4 jika memadai). BuildKit berbagi pnpm store dan Next.js cache; tidak lagi membangun MinIO/MC dari source Go. Semua runtime dan provisioning image harus lolos Trivy HIGH/CRITICAL. Perubahan image MinIO pada volume existing diblokir sebelum downtime; pemindahan dari image lama membutuhkan backup/restore terverifikasi dan cutover khusus karena UID dan distribusi storage berubah. Jangan mengganti ownership volume produksi secara otomatis. PostgreSQL tetap major 16 dan Redis major 7; validasi data existing di staging sebelum update. FORCE_BUILD=1 tetap memakai cache. Tidak ada klaim benchmark sebelum pengukuran VPS.

### Verifikasi
Gate CI (manual selama trigger PR/push dinonaktifkan) wajib memvalidasi 9 service produk dan scanner disposable, ketiga listener backend, worker, shared backend image, empat database dan migrasi, Redis ACL, login dan security gate; Playwright hanya dijalankan lokal pada stack disposable. Fresh deploy di staging sebelum production. Isolasi runtime antar tiga API berkurang; kegagalan satu proses merestart backend. Worker tidak ikut berhenti karena kegagalan proses backend, tetapi dapat restart saat image backend diperbarui.

## Security baseline

Scope: B2C Wedding Invitation Store, Docker Compose on a single VPS. This is a baseline, not a certification. MFA, backup, restore and disaster recovery are explicitly deferred.

### Controls

- Session tokens are random, hashed in Redis, revoked on logout and invalidated by account version on password reset/deactivation. Role and object ownership are checked at the API.
- Login and guest writes fail closed when rate limiting fails. Public reads can still fall back to PostgreSQL. Enable trusted client IP only behind a reverse proxy that overwrites the header.
- Separate API, database and object storage networks; no public backend ports. Backend co-locates order, invitation and Media API; process-level environment filtering is not a container security boundary. Worker stays isolated from the API network. Two Redis instances: ACL-separated auth/invitation keyspaces in redis-app and an independent persistent redis-queue. Shared app memory is bounded with noeviction; saturation can affect both auth and invitation writes.
- One PostgreSQL cluster, four databases with distinct non-superuser owners and runtime roles. Public database CONNECT is revoked and domain owners are used for migrations; applications use separate non-superuser DML roles. MinIO runtime user has policy limited to wedding-media objects; the bootstrap job alone receives root credentials. Confirm grants and deny access outside the bucket on staging.
- Strong distinct URL-safe secrets, generated for new keys, no production .env in Git. Do not rotate existing database/bootstrap passwords by changing .env alone. Keep the host and Git credentials protected; revoke exposed tokens.
- Application containers run non-root where defined, drop capabilities, restrict process/memory/CPU limits and rotate logs. Tune limits with load tests on VPS.
- Invitation domain schema must match frontend; validate both at backend and BFF. Media ownership remains mandatory. Upload is bounded, limited to one concurrent request per customer per frontend process and four total. Maximum 24 MP photo, 180-second/4096-pixel video; serve processed variants only.
- Existing Next.js CSRF origin checks, same-origin upload restriction, CSP, frame deny, nosniff, referrer and permissions policy. HSTS must be configured at the HTTPS termination proxy.

### Verification and deployment gate

Run typecheck, lint, unit/integration tests, knip, builds and Playwright per AGENTS.md. Run make security for Gitleaks, Semgrep and Trivy dependency/IaC scans. The scanners receive a clean committed source snapshot, not .env. Results require review; HIGH/CRITICAL and detected secrets are blocking by default. Tool images and remote rules must be reviewed, periodically updated and preferably pinned by digest. The Platform CI source-security gate runs the same checks; GitHub branch protection/required checks must be enabled by the repository owner when supported by the account plan.

- `make security-preflight`: ensure the three source scanner images are locally available (pull missing images only). The default Gitleaks, Semgrep and Trivy images use official Docker Hub multi-platform digests. Registry access is still required for missing images and remote rules/databases. Override with `GITLEAKS_IMAGE`, `SEMGREP_IMAGE`, or `TRIVY_IMAGE` only after reviewing the replacement and its digest; for example `GITLEAKS_IMAGE=ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f make security-secret` uses the same published index on GHCR. Pull failures and scanner findings remain blocking. No automatic fallback to an unverified image. DAST remains separate from source scans.
- make security-container: scan running stack images; needs temporary disk for one image archive at a time.
- make security-sbom: CycloneDX SBOM for running images; output stays local, do not commit it.
- SECURITY_DAST_STAGING=1 make security-dast: passive ZAP baseline on an isolated staging stack; warning-only findings need review. Never use active attacks on production. This does not replace authenticated DAST or penetration testing.
- SECURITY_GATE=1 make update: run source checks before build. Do not deploy an unreviewed commit. Automatic application rollback is not implemented; a schema-compatible prior image/commit is required before rollback.
- make security-status: inspect service health and selected recent security events. Current logs are operational event logs, not tamper-evident audit storage.

### Remaining operational requirements

Before declaring production mature, configure the actual reverse proxy/host (HSTS, trusted client IP, TLS, firewall and SSH restrictions); configure WAF/DDoS and bot mitigation with the selected provider; configure external monitoring, alerts and durable audit storage, and define an incident-response procedure. Verify new credential provisioning and all existing data on staging. Per-command Redis ACL, separate MinIO worker credentials, read-only filesystems, image digest pinning, malware scanning, guest moderation/identity, and authenticated DAST require further validation or implementation. Do not infer these are enabled from this document.

Report vulnerabilities privately to the repository owner via an agreed private channel. Do not post credentials or real customer data in issues, screenshots or CI logs.

## Deployment VPS

Prasyarat: Git, GNU Make, Docker + Compose v2, Python 3, flock (util-linux), reverse proxy HTTPS pada network proxy.

### Fresh deploy
Baca [topologi service](#topologi-service-wedding) dan [baseline keamanan](#security-baseline). Topologi baru tidak memigrasikan empat database lama secara otomatis. Backup data yang dibutuhkan, dan lakukan reset khusus stack ini bila memang menghendaki fresh deploy. Jangan prune volume global pada host yang menjalankan aplikasi lain. Skrip menolak volume database lama berlabel project yang sama.

1. Clone `mumix-platform`. Untuk nomor WhatsApp produksi, salin `apps/wedding/.env.example` ke `apps/wedding/.env` dengan permission 0600 bila belum ada, lalu isi `ADMIN_WA` yang benar. Jangan menimpa `.env` existing.
2. Dari root, jalankan `make config PRODUCT=wedding` untuk inisialisasi dan validasi tanpa rollout, lalu `make deploy PRODUCT=wedding` untuk build, instalasi dan verifikasi internal. Jika tidak ditemukan volume atau container Wedding existing, skrip menginisialisasi `.env` bila belum ada dan menghasilkan seluruh password/token internal yang kosong atau masih berupa contoh. Nilai valid yang sudah ada dipertahankan. Periksa `ADMIN_WA` sebelum membuka layanan publik.
3. Isi kredensial admin (atau ADMIN_EMAIL dan ADMIN_PASSWORD). Jika terdapat state Wedding existing, gunakan `.env` produksi sebelumnya; deploy/update menolak secret hilang, lemah, duplikat atau konflik dengan environment shell, tanpa merotasi kredensial. Jangan gunakan fresh deploy untuk memperbaiki state produksi.
4. Reverse proxy menuju http://wedding-frontend:3000 (gunakan nama unik ini pada network bersama). Hanya frontend pada network proxy.
5. Verifikasi login, order, publish, upload, worker, RSVP dan seluruh tema.

### Email akun pelanggan

Admin membuat akun dari **Data Pelanggan**. Wedding menyimpan akun, token 24 jam, dan antrean email terenkripsi di auth-db dalam satu transaksi. Pelanggan menetapkan kata sandi dari email lalu masuk di `/dashboard/login`. Pemulihan mandiri tersedia lewat **Lupa kata sandi?**. Admin dapat menerbitkan atau mengirim ulang tautan reset 30 menit ke email pelanggan, serta mengirim ulang tautan pengaturan sebelum pengaturan berhasil. Versi akun bertambah ketika kata sandi selesai diubah, sehingga setiap sesi Redis lama langsung ditolak. Status akun, pesanan dan undangan mengikuti aturan yang sudah berlaku. Admin memakai `/admin/login`. [Siklus akun pelanggan dan implikasi migrasi](../../README.md#siklus-kata-sandi-akun).

Hanya layanan `core` yang memakai SMTP. Siapkan konfigurasi pusat dan kunci outbox Wedding menurut [operasi SMTP](../../README.md#siklus-kata-sandi-akun). `APP_ORIGIN` adalah origin frontend yang dipakai untuk tautan email dan pemeriksaan Origin pada BFF. Aktifkan `TRUST_INGRESS_REAL_IP=true` di belakang reverse proxy yang menimpa `X-Real-IP`, agar pembatas per-IP memakai alamat klien. Status **Diterima server email** berarti SMTP mengonfirmasi penerimaan pesan.

### Update
Dari root, pilih revisi dengan `git pull --ff-only`, lalu `make update PRODUCT=wedding`; operator memakai checkout saat ini, build selektif berdasarkan tree Git, init database logis, migrasi Prisma dan provisioning sebelum mengganti aplikasi. Gunakan FORCE_BUILD=1 make update PRODUCT=wedding jika perlu build ulang; cache Docker tetap digunakan. SECURITY_GATE=1 make update PRODUCT=wedding menjalankan source security scans. Jangan prune image/cache setiap update. Jangan ubah password root database atau MinIO di .env saja; rotasi perlu direncanakan. Tidak ada rollback otomatis; cek kompatibilitas schema.

Migration image memakai schema `public` secara eksplisit, menjalankan `prisma migrate deploy` dan `prisma migrate status`, lalu VPS memverifikasi bahwa setiap migrasi dalam checkout tercatat selesai di database domain yang benar. Jika verifikasi gagal, deployment berhenti sebelum provisioning atau mengganti aplikasi. Untuk diagnosis tanpa mengubah data, jalankan `bash infra/deploy/database-access.sh verify media` (atau `auth`, `order`, `invitation`). Jangan membuat tabel `_prisma_migrations` manual atau menghapus volume.

MinIO dan MC dibangun dari source pin resmi pada cold build. Setelah image tersedia, update yang tidak mengubah sumber MinIO melewati build tersebut. Redis app memisahkan auth/invitation melalui ACL; Redis queue terpisah. Cek docker compose ps dan docker compose logs --tail=50 core backend worker jika ada gangguan. Jangan tampilkan secret atau menghapus volume saat troubleshooting.

Upgrade dari 10 service menghapus hanya container Media API lama berlabel project yang sama setelah build dan migrasi berhasil; volume tetap dipertahankan. Backend dan worker memakai image yang sama, tetapi worker berjalan terpisah. Cache Next.js dan Prisma dapat digunakan kembali. Atur MIGRATION_BUILD_PARALLEL=1 jika RAM terbatas (default 2).

### CPU limit
Default untuk host 4 CPU: frontend/core 1.5, backend 3, worker 2. Batas per container bukan reservasi CPU; total dapat melebihi kapasitas host. Override WEDDING_NODE_CPUS, WEDDING_BACKEND_CPUS, WEDDING_WORKER_CPUS di .env bila diperlukan. Deploy memvalidasi setiap limit terhadap jumlah CPU daemon sebelum build atau recreate. Jangan menghapus limit; sesuaikan berdasarkan pengukuran beban.

### Nama container
Nama service Compose tetap singkat (contoh `postgres`), sedangkan nama container eksplisit mengikuti `${COMPOSE_PROJECT_NAME}-<service>` tanpa suffix instance (contoh `wedding-postgres`). `docker-compose.yml` menetapkan `name: wedding` sehingga folder clone boleh bernama `mumix-wedding`. Deploy/update menolak override nama yang berbeda. Sebelum berpindah folder, verifikasi label project container lama, salin `.env` lama tanpa rotasi kredensial, dan pastikan `docker compose ps` mengenali container existing. Jangan hapus folder lama sebelum bind mount tidak lagi menunjuk ke sana. Gunakan nama project `wedding` pada VPS ini; jangan mengganti project yang sudah mempunyai volume tanpa merencanakan perpindahan data. Nama tetap tidak mendukung scaling replika untuk service yang sama. Provisioning `storage-init` berjalan sekali dengan nama `wedding-storage-init` dan dihapus otomatis setelah selesai. Gunakan `docker compose logs postgres` dan `docker compose exec postgres ...`. Pada network proxy bersama gunakan `wedding-frontend:3000`. Jangan hapus container `postgres` milik project lain.

### Production data consistency

- `make update` requires the existing canonical volume `wedding_postgres_data` and nonempty migration history in every configured database, an active admin account and nonempty theme tables. Never use fresh deploy to work around a missing production database. A conflicting running stack or network alias blocks deployment; inspect and resolve it manually. Alternate volumes are not deleted or merged.
- The host-level lock `/run/lock/wedding-deploy.lock` serializes this script across checkouts on the same host. Use the same deployment user and local Docker daemon. Build completes before intentional downtime; frontend, core, backend and worker are stopped during update migrations. No automatic rollback or volume deletion.
- Compare pre/post migration theme price, crossed-out price, version, availability and protected business row counts. Existing settings must be identical and new theme IDs must match in both databases and start inactive. A deliberate business-data migration needs a separately reviewed guard policy. On failure the release stops; inspect the printed private snapshot directory and database state before retrying. These snapshots contain counts and theme settings only, not a database backup. The guard cannot identify which of two already-initialized databases contains the original production data.
- On the first upgrade introducing this guard, pull the release with `git pull --ff-only` before invoking `make update` so the new shell script is loaded from the beginning. Subsequent updates use the guard already present in the checkout.
- Before restarting frontend ingress the catalog API smoke test exercises the internal service credential. For login diagnosis correlate request IDs from frontend and backend logs; internal order authorization failures are not user-session failures. Do not log tokens. The reverse proxy should target only `wedding-frontend:3000`.

#### Reset password admin produksi

Jalankan `make reset-password PRODUCT=wedding` sesuai [runbook pemulihan admin](../../infra/README.md#pemulihan-admin).

## Invitation Service

Service Fastify ini menyimpan undangan, RSVP, ucapan, dan presentasi tema di `invitation-db`.

| Endpoint | Akses | Keterangan |
| --- | --- | --- |
| `GET /orders/:orderId/invitation` | Pelanggan pemilik | Ambil data dan versi. |
| `PUT /orders/:orderId/invitation` | Pelanggan pemilik | `{ expectedVersion, slug, content }`; versi `0` untuk buat; saat LIVE slug tetap. |
| `POST /orders/:orderId/invitation/publish` | Pelanggan pemilik | Publish dari `{ expectedVersion }`. |
| `GET /orders/:orderId/invitation/response-counts` | Pelanggan pemilik | Total RSVP dan ucapan. |
| `GET /orders/:orderId/invitation/responses` | Pelanggan pemilik | Rincian RSVP dan ucapan. |
| `GET /admin/invitations/:orderId` | Admin | Monitoring slug, status, versi. |
| `POST /admin/invitations/:orderId/expire` | Admin | Expire dari `{ expectedVersion }`. |
| `GET /internal/public-invitations/:slug` | Token media internal | Cari order undangan LIVE untuk BFF. |
| `GET /:slug` | Publik | Konten LIVE (cache `inv:{slug}`). |
| `GET /:slug/wishes` | Publik | Daftar ucapan dan agregat kehadiran. |
| `POST /:slug/wishes` | Publik | `{ name, message, website? }`. |
| `POST /:slug/rsvp` | Publik | `{ name, attendance, guestCount, website? }`. |
| `GET /themes/catalog` | BFF/publik | Metadata, harga, dan preview dari database. |
| `GET /theme-presentations/:themeId` | BFF/publik | `theme`, `labels`, `demoContent`, `demoMedia`, `demoWishes`. |

**Validasi:** pagination `offset=0`, `limit=20` (maksimal 50); nama tamu 1–60, ucapan 1–500 karakter. `HADIR` 1–10 tamu; `TIDAK_HADIR` 0. Kosongkan honeypot `website`. Rate limit: 5 permintaan/IP/menit untuk setiap endpoint tamu dan undangan; konfigurasi `INVITATION_TRUST_PROXY` jika BFF meneruskan IP asli.

**Status:** draf menyimpan JSON; publish menuntut data wajib dan kontrak `themeContent` frontend. `expectedVersion` basi → `409`; `EXPIRED` → `410`. `LIVE` boleh diubah kontennya tanpa ganti slug dan menghapus cache Redis. Semua payload undangan berasal dari `Invitation.content`; label/demo/metadata **hanya** `ThemePresentation`, bukan JSX tema.

**Sinkronisasi order:** samakan `ORDER_STATUS_SYNC_TOKEN` dengan order-service. Publish/expire mengembalikan `200` bila order terbarui; bila upstream gagal, `202` dengan `meta.orderSynced: false`, dan retry tertunda dari PostgreSQL. Terapkan migrasi `pnpm prisma migrate deploy` pada database milik service **sebelum** aplikasi diaktifkan.

## Media Service dan Worker

API internal; BFF meneruskan bearer session pelanggan. Service memeriksa kepemilikan, status, dan `expectedVersion` lewat order-service. Order `EXPIRED` → `410`, versi basi → `409`. Penggantian media (`replacesId`) hanya pada `ASSIGNED`; mutasi pada `LIVE` ditolak 409, `EXPIRED` 410; media terpasang tidak dapat dihapus langsung. Guard juga memeriksa status undangan otoritatif bila sinkronisasi order tertunda.

| Endpoint | Data | Hasil |
| --- | --- | --- |
| `GET /orders/:orderId/media?expectedVersion=...` | Versi order | Daftar media terpasang. |
| `POST /orders/:orderId/media/uploads` | `{ expectedVersion, contentType, sizeBytes, replacesId? }` | `201`: asset `PENDING` dan URL MinIO PUT berlaku 15 menit. |
| `POST /orders/:orderId/media/:id/confirm` | `{ expectedVersion }` | Verifikasi ukuran/tipe/bytes, simpan `ATTACHED`, jadwalkan olah; panggil ulang untuk melihat variants. |
| `DELETE /orders/:orderId/media/:id` | `{ expectedVersion }` | `204` membatalkan `PENDING`; menghapus `ATTACHED` langsung ditolak `409`. |
| `GET /internal/orders/:orderId/media/:id` | `MEDIA_DELIVERY_TOKEN` | URL GET singkat untuk media terpasang. |

**Upload:** kirim bytes persis dengan `Content-Type` dan `Content-Length` pada URL presigned menggunakan endpoint MinIO internal. Per order maksimal **13 foto** JPEG/PNG/WebP @ **5 MiB** dan **1 video** MP4 @ **50 MiB**; slot `PENDING` dihitung. Untuk mengganti, kirim `replacesId` dengan jenis media sama; gunakan ID logis dari daftar media untuk `replacesId`. File lama tetap dilayani sampai worker menyelesaikan seluruh varian pengganti, lalu perpindahan slot atomik mempertahankan ID logis dan menandai file lama `ORPHANED`. Pembatalan/kedaluwarsa reservasi atau olahan pengganti yang tertunda mengembalikan file semula.

**Worker:** API memakai `pnpm start`; pekerja terpisah `pnpm start:worker` (`PORT=4005`). Gunakan PostgreSQL, Redis, dan bucket MinIO privat yang sama; runtime membuat bucket bila belum tersedia. FFmpeg wajib tersedia dalam image worker. BullMQ menghasilkan WebP ≤2560px (kualitas 90, tanpa upscale), JPEG OG 1200×630 <300 KB, video MP4 H.264 720p. Rekonsiliasi setiap menit; GC pukul 00:00 UTC membuang `PENDING` >24 jam, `ORPHANED` >7 hari, dan staging terpakai yang kedaluwarsa.

**Migrasi:** gunakan image khusus `infra/deploy/migrate.Dockerfile` (sama seperti `make deploy` / `make update`), bukan asumsi adanya Prisma CLI pada image runtime. Contoh dari root repo:

```sh
docker build -f infra/deploy/migrate.Dockerfile -t wedding-media-migrations services/media-service
docker run --rm --network wedding_database -e DATABASE_URL="$DATABASE_URL" wedding-media-migrations
```

Samakan `MEDIA_DELIVERY_TOKEN` antara BFF, media API, dan invitation-service. BFF mengonfirmasi undangan masih LIVE sebelum meneruskan media publik.

Peningkatan kualitas berlaku untuk pemrosesan foto baru; hasil olahan lama tetap tersedia dan tidak diubah otomatis. File asli tetap privat.

## Order Service

| Endpoint | Akses | Fungsi |
| --- | --- | --- |
| `POST /admin/orders` | Admin | Buat order `ASSIGNED` versi 1 dari `{ customerId, themeId }`. |
| `GET /admin/orders/pending` | Admin | Daftar `ASSIGNED`; setelah publish otomatis hilang. |
| `GET /admin/monitoring` | Admin | `customers`, `activeOrders`, `expiredOrders`, `invitationStatuses`. |
| `GET /orders` | Pelanggan | Semua order sendiri, terbaru dahulu. |
| `GET /orders/history` | Pelanggan | Order `EXPIRED` sendiri, terbaru kedaluwarsa dahulu. |
| `GET /internal/orders/:id/status` | Token antarlayanan | Baca status/versi setelah respons status hilang. |
| `PATCH /internal/orders/:id/status` | Token antarlayanan | `{ status, expectedVersion }`; hanya `ASSIGNED → LIVE → EXPIRED`, konflik `409`. |

Permintaan Admin/pelanggan memakai bearer session auth-service (`GET /auth/session`) dan meneruskan `x-request-id`. Assignment hanya untuk pelanggan aktif dari `GET /users` dan tema yang terdaftar **aktif** di `order-db.ThemeAvailability`; status tema dicek atomik dengan `FOR SHARE` dalam transaksi. `GET /admin/themes` mengembalikan seluruh tema (aktif maupun nonaktif), sedangkan `PATCH /admin/themes/:themeId/availability` memakai `expectedVersion` dan menolak penonaktifan jika ada pesanan ASSIGNED/LIVE. Tidak ada allowlist tema di ENV.

`ORDER_STATUS_SYNC_TOKEN` wajib token URL-safe acak ≥32 karakter dan sama dengan invitation-service. Endpoint internal menolak akses tanpa token; sinkronisasi memakai versi order saat ini. Monitoring juga mencakup pelanggan tanpa pesanan (`deletedAt = null` berarti aktif).

Jalankan migrasi Prisma terhadap `order-db` sebelum aplikasi. Enam tema bawaan mempertahankan status aktifnya; default `ThemeAvailability.active=false` untuk tema baru. Registrasikan ID melalui migrasi baru bersama `ThemePresentation` di `invitation-db`, lalu aktifkan setelah renderer dan demo diverifikasi. Unit/integration test Vitest memakai PGlite + Prisma PostgreSQL adapter.

## Web Frontend

Next.js App Router adalah **satu-satunya ingress publik**. Server Actions/route handler menjadi BFF untuk auth-, order-, invitation-, dan media-service pada jaringan internal. Sesi di cookie `HttpOnly`; keranjang menyimpan ID tema lokal dan checkout membuka WhatsApp.

**Konfigurasi:** `ADMIN_WA` angka internasional tanpa `+`; `MEDIA_DELIVERY_TOKEN` sama dengan invitation/media-service. Untuk rate limit tamu di belakang proxy, gunakan `TRUST_INGRESS_REAL_IP` hanya jika ingress menimpa `X-Real-IP`, lalu tetapkan `INVITATION_TRUST_PROXY` ke alamat/CIDR BFF tepercaya.

**Tema:** registry `src/themes` hanya mendaftarkan ID/kontrak; `import()` memuat renderer terpilih. Tiap `src/themes/<themeId>/` mandiri dalam layout/UI/UX, CSS, dekorasi, motion, dan interaksi. Efek micro-interaction kaya warna ditulis di `micro-interactions.css` lokal tiap tema, sementara `ambient-scene.tsx/css` menghasilkan puluhan motif vektor yang berulang terus-menerus (burung, kupu-kupu, bunga, bintang jatuh, motif batik, gelembung sesuai tema) pada **cover dan seluruh section yang benar-benar tersedia**, tanpa teks atau dependensi animasi. Kedua jenis efek harus mendukung `prefers-reduced-motion`, membatasi elemen bergerak di mobile, dan tidak menghalangi informasi atau klik. Semua data undangan (`Invitation.content`), label, metadata/harga katalog, dan demo (`ThemePresentation`) dibaca melalui invitation-service; **jangan hardcode teks atau data contoh di renderer**. Untuk tema baru, daftarkan renderer serta `ThemePresentation` dan `ThemeAvailability` lewat migrasi. Tema baru nonaktif hingga admin mengaktifkan setelah demo diuji; ID tema tidak perlu diatur melalui ENV. Lihat [AGENTS.md](AGENTS.md) dan [E2E](#playwright-e2e).

## Aset foto undangan DEMO — pasangan Indonesia berhijab

### Standar aset

Enam tema: Botanical, Nocturne, Velvet Rose, Puspa Jawa, Ivory Studio, dan Azura. **Semua mempelai wanita wajib berhijab pada setiap foto yang menampilkannya.** Satu pasangan Indonesia yang konsisten per tema; pasangan berbeda antartema. Semua adegan harus berbeda, bukan variasi crop foto yang sama.

| Peran | Nama berkas |
| --- | --- |
| Sampul demo dan Collections | `demo-id-2026-{theme}-cover.webp` |
| Profil wanita | `demo-id-2026-{theme}-bride.webp` |
| Profil pria | `demo-id-2026-{theme}-groom.webp` |
| Galeri pertama | `demo-id-2026-{theme}-gallery.webp` |
| Lima galeri tambahan | `demo-id-2026-{theme}-gallery-02.webp` sampai `gallery-06.webp` |

Total target: 54 WebP, sembilan foto per tema, enam foto galeri yang berbeda dari foto profil maupun sampul. Setiap foto harus berasal dari generasi tunggal beresolusi asli minimal 1536 piksel pada sisi terpanjang dan 900 piksel pada sisi terpendek (termasuk 1024×1536, 1536×1024, atau rasio lanskap HD sebanding), bukan hasil potong thumbnail/kolase atau upscale. Sampul wajib memperlihatkan kedua mempelai dan hijab wanita dengan jelas. Profil bride/groom hanya memuat mempelai yang sesuai.

### Implementasi

- Sumber URL media tetap `ThemePresentation.demoMedia`; daftar foto berasal dari `ThemePresentation.demoContent.media`.
- Sampul Collections memakai aset sampul DEMO yang sama. Profil tidak diduplikasi ke galeri DEMO. Foto pelanggan LIVE tidak diubah oleh tooling aset DEMO.
- Pertahankan URL berversi saat aset berubah. Galeri dan popup harus memakai sumber HD, menjaga rasio asli serta tidak memperbesar gambar melampaui ukuran intrinsik.

### Review dan instalasi

Dari `apps/wedding`:

```sh
node scripts/demo-photo-review.mjs validate /path/to/new-webp-assets
node scripts/demo-photo-review.mjs preview /path/to/new-webp-assets
# Hanya setelah review visual dan kualitas seluruh foto:
node scripts/demo-photo-review.mjs install /path/to/new-webp-assets --visually-reviewed
node scripts/demo-photo-review.mjs check
```

Preview menampilkan seluruh foto per tema. Periksa wajah, hijab, pakaian, pose, ketajaman, dan konsistensi karakter; pastikan gambar tidak berisi batas kolase atau teks. Install memvalidasi format dan hash unik seluruh file sebelum menyalin aset ke `public/storefront`. Check mengikat catatan review manual pada hash file yang terpasang. Hash tidak membuktikan konsistensi visual.

Unit test memeriksa 54 aset unik dan pemetaan migrasi. Playwright memeriksa enam foto galeri per tema, dua profil, sampul, URL unik, dan kecocokan sampul Collections.

### Verifikasi
Periksa kualitas visual dan konsistensi pasangan pada setiap tema yang ditampilkan; hash dan ukuran bukan bukti identitas atau ketajaman. Jangan mengaktifkan tema dengan aset placeholder tanpa review. Uji tampilan mobile/desktop, popup, sampul dan galeri.

## Video bersama DEMO

Satu video lokal untuk Botanical, Nocturne, Velvet Rose, Puspa Jawa, Ivory Studio dan Azura. Renderer Gallery dan ViewportVideo tetap sama dengan LIVE; nilai DEMO melalui ThemePresentation, tanpa perubahan media pelanggan.

Target: 15 detik, 1920×1080, 30 FPS, H.264 MP4, tanpa audio, maksimal 4 MiB. Tanpa wajah, nama, tanggal, logo atau watermark.

### Referensi sumber dan atribusi

Empat sumber Pexels, berlisensi penggunaan komersial: https://www.pexels.com/license/ (dicek 24 November 2026). Metadata halaman menyatakan semua sumber berikut 1920×1080 dan berdurasi cukup. Pemeriksaan visual seluruh frame tetap wajib sebelum merge.

| Adegan | Kreator | Sumber |
|---|---|---|
| Cincin | MELQUIZEDEQUE ALMEIDA | https://www.pexels.com/video/elegant-wedding-rings-in-red-velvet-box-38647468/ |
| Buket | Sini Ko | https://www.pexels.com/video/elegant-bridal-bouquet-with-white-roses-30081239/ |
| Tangan | Генрих Стурки | https://www.pexels.com/video/close-up-on-hands-of-wedding-couple-10888027/ |
| Dekorasi | Agung Pandit Wiguna | https://www.pexels.com/video/elegant-table-setting-with-floral-centerpiece-30220214/ |

### Memperbarui aset

Jalankan dari `apps/wedding` dengan curl, FFmpeg dan ffprobe:

```sh
bash scripts/build-demo-wedding-video.sh --download
```

Alternatif offline: masukkan empat klip yang sudah diunduh sebagai argumen, urutan cincin, buket, tangan, dekorasi. Script menghasilkan `services/web-frontend/public/storefront/demo-wedding.mp4` secara atomik setelah validasi durasi, ukuran, resolusi, codec, frame rate dan ketiadaan audio. Review visual keseluruhan video sebelum commit. Tidak ada unduhan eksternal pada build ataupun runtime. Jalankan seluruh gate AGENTS.md dan Playwright sebelum merge. Tidak boleh menggunakan fixture pengujian sebagai aset demo.

Tema baru harus memakai URL bersama melalui migrasi presentasi. Ubah versi URL apabila isi aset berubah.

Aset lokal `services/web-frontend/public/storefront/demo-wedding.mp4` tersedia pada tree saat ini. Keberadaan file bukan bukti provenance, pemeriksaan frame atau kelulusan gate; verifikasi sebelum mengganti atau mengaktifkan aset.

## Sampul DEMO Minangkabau

Minangkala dan Singgasana Minang masing-masing memakai satu WebP asli berukuran 1024 × 1536. Gambar dibuat khusus untuk sampul DEMO dengan pasangan yang berbeda. Collections memakai URL berversi yang sama dengan sampul dari `ThemePresentation.demoMedia`. Pemetaan migrasi hanya menyentuh entri sampul kedua tema.

Singgasana menempatkan teks dan tombol di bawah area wajah. Ornamen sampul berada di tepi, sementara sambutan dan doa memakai satu bagian pembuka. Undangan pelanggan yang belum memiliki foto memakai artwork fallback tema.

### Verifikasi dan aktivasi

Di stack pengujian terisolasi yang sudah dimigrasi, aktifkan kedua tema lewat fixture order. Dari `apps/wedding`, jalankan:

```sh
E2E_MINANGKALA_VISUAL=1 E2E_SINGGASANA_VISUAL=1 E2E_RESPONSIVE_SCREENSHOTS=1 \
  pnpm --dir tests/e2e test minang-cover.spec.ts minangkala-motion.spec.ts singgasana-minang-motion.spec.ts
```

Tinjau tangkapan layar sampul dan kartu Collections. Kedua tema tetap mengikuti gate aktivasi masing-masing. Minangkala sudah memiliki set WebP potret dan galeri khusus (migrasi 20261203223000); Singgasana Minang masih memerlukan set eksklusif dengan pasangan konsisten sebelum aktivasi. Tinjau visual keduanya.

## Minangkala — renderer dan verifikasi

Renderer: `services/web-frontend/src/themes/minangkala/index.tsx`. Tema menggabungkan `MinangkalaMotion`, `MinangkalaAtmosphere`, motion CSS, ornamen Minangkabau, opening bersama, chapter navigation dan section opsional mengikuti data.

Pertahankan ornamen asli, entrance per elemen, gerak ambient, reduced-motion dan kontrak cover, galeri, RSVP/guestbook bersama. Jangan gunakan aset atau source kompetitor. Ketersediaan dan harga tema berasal dari database; jangan menyimpulkan status LIVE dari keberadaan renderer.

Foto demo terdiri dari sampul, dua potret mempelai, dan enam foto galeri dalam format WebP. Potret dan galeri dibuat dari referensi wajah dan busana pasangan di sampul Minangkala. URL foto berasal dari `ThemePresentation.demoMedia`. Foto undangan LIVE berasal dari media pesanan.

Sebelum aktivasi, tinjau konsistensi foto demo, harga, dan data presentasi. Jalankan lint, typecheck, unit test, dan build frontend, lalu validasi migrasi. Jalankan `tests/e2e/minangkala-photo-assets.spec.ts` dan `tests/e2e/minangkala-motion.spec.ts` pada stack fixture dengan tema aktif. Gunakan `E2E_MINANGKALA_VISUAL=1` dan `E2E_RESPONSIVE_SCREENSHOTS=1` untuk meninjau mobile, desktop, dan reduced motion.

## Postmark — renderer dan verifikasi

Referensi desain: [Figma](https://www.figma.com/design/uV0Jwcm2QpqpGgN7zU3TgU?node-id=1-2), [Canva](https://canva.link/vyx5t6sygi7ti3t).

Renderer: `services/web-frontend/src/themes/postmark/index.tsx`. Visual surat vintage dengan `PostalArtwork`, `PostmarkAtmosphere`, CSS motion dan komponen opening, navigasi, section serta galeri bersama. Pertahankan foto sampul, kontrak bisnis dan data dari presentasi tema. Tidak ada klaim status aktivasi atau harga dari source saja.

Sebelum aktivasi, pastikan aset khusus pasangan Indonesia berhijab HD, bukan placeholder tema lain. Review harga dan data presentasi. Jalankan lint/typecheck/unit/build, validasi migrasi kedua database, `tests/e2e/postmark-visual.spec.ts` dan tes cover pada stack fixture dengan tema aktif. Gunakan `E2E_RESPONSIVE_SCREENSHOTS=1` dan periksa mobile/desktop, reduced motion, fokus, fixed desktop photo, optional section dan galeri.

## Singgasana Minang — Fully Animated Royal Heritage

Renderer independen, kategori Adat Minangkabau, palet hitam arang, marun, emas, gading dan hijau tua. Ornamen SVG asli (gonjong, ukiran, songket, pilar, medali, naskah, perbukitan) pada setiap bagian; animasi masuk per elemen, ambient berbeda, parallax progresif, reduced-motion dan pause offscreen. Kontrak LIVE, musik, navigasi, galeri HD, RSVP, ucapan dan media pelanggan tidak diubah.

### Gate aktivasi

- Migrasi mendaftarkan tema **nonaktif**. Harga awal migrasi Rp99.000 dari Rp199.000; konfirmasi harga aktual di admin sebelum aktivasi.
- Sampul DEMO dan Collections menggunakan foto Singgasana yang sama. Potret dan galeri DEMO sementara masih memakai foto Puspa Jawa. Sebelum aktivasi, ganti keduanya melalui migrasi baru dengan foto eksklusif pasangan di sampul sesuai [standar aset](#aset-foto-undangan-demo--pasangan-indonesia-berhijab).
- Jalankan lint, typecheck, unit, build, migrasi PostgreSQL dan Playwright mobile/desktop termasuk buka undangan, setiap section, reduced-motion, navigasi, galeri, RSVP dan musik. Belum ada klaim visual atau CI lulus.

Lihat [integrasi sampul](#sampul-demo-minangkabau) untuk pemetaan foto, tata letak sampul, dan perintah uji visual.

## Surat Cinta Klasik

Surat Cinta Klasik (`surat-cinta-klasik`, MX-010) memakai kategori **Klasik** dan renderer tersendiri untuk DEMO, REVIEW, dan LIVE. Sampul memakai foto berbingkai lengkung dengan tekstur kertas gading. Foto demo berupa ilustrasi fotografis sintetis yang disimpan sebagai WebP lokal. Undangan pelanggan memakai foto pesanannya atau ilustrasi botani tema ketika foto sampul tidak tersedia.

Migrasi `ThemePresentation` memasukkan data contoh, metadata, dan harga awal Rp75.000 dengan harga coret Rp149.000. Admin dapat menyesuaikan harga di **Data Tema**. Migrasi `ThemeAvailability` mendaftarkan tema dalam status nonaktif.

Untuk verifikasi visual, aktifkan tema pada stack pengujian terpisah yang sudah dimigrasi, lalu jalankan dari `apps/wedding`:

```sh
E2E_SURAT_CINTA_KLASIK_VISUAL=1 E2E_RESPONSIVE_SCREENSHOTS=1 \
  pnpm --dir tests/e2e test theme-responsive.spec.ts --grep 'surat-cinta-klasik|Surat Cinta Klasik'
```

Untuk menahan peluncuran, biarkan tema nonaktif. Setelah aktivasi, aturan Admin yang sama berlaku jika tema sudah memiliki pesanan Draf atau LIVE.

### Media demo

Album demo memuat sampul asli, dua potret mempelai dan enam foto galeri (satu foto asli serta lima komposisi crop editorial dari foto sampul/galeri asli). Potret awal berasal dari sampul; telah diganti dua WebP melalui migrasi HD (lihat subbagian berikut). SVG galeri lokal menyematkan WebP sumber agar crop tetap tampil sebagai gambar mandiri, termasuk lightbox. Ini bukan enam pemotretan independen atau aset HD baru. Video menggunakan video demo bersama yang sudah digunakan tema lain. Migrasi media demo dan potret HD hanya memperbarui `ThemePresentation` untuk Surat Cinta Klasik; data undangan pelanggan tetap utuh.

Uji album di stack pengujian dengan tema aktif: `E2E_SURAT_CINTA_KLASIK_VISUAL=1 pnpm --dir tests/e2e test surat-cinta-klasik-demo-media.spec.ts`.

#### Penggantian potret HD

Migrasi HD mengalihkan dua ID potret ke WebP lokal versi baru tanpa mengganti sampul atau galeri. Aset `surat-cinta-klasik-bride.webp` dan `surat-cinta-klasik-groom.webp` berukuran 1024 × 1536. Keduanya berasal dari panel foto sintetis baru (sumber 766 × 1024) yang disesuaikan ukurannya, bukan pembesaran crop sampul lama. Resolusi file bukan resolusi asli generasi. Tinjau konsistensi visual dengan sampul serta ketajaman pada browser sebelum rilis. Vitest memeriksa format dan dimensi file serta perbedaan payload; Playwright memeriksa tampilan mobile dan desktop dengan tema aktif.

## Playwright E2E

Jalankan terhadap **stack pengujian terisolasi**, bukan produksi: empat database PostgreSQL yang sudah dimigrasi, seluruh service, Redis, MinIO privat, dan media-worker. Siapkan `ADMIN_WA` dan `MEDIA_DELIVERY_TOKEN`. Pastikan migrasi tema di kedua database telah berjalan (termasuk Botanical dan Nocturne yang aktif); tidak diperlukan konfigurasi daftar tema di ENV.

Seed Admin setelah auth-service hidup:

```sh
export ADMIN_EMAIL ADMIN_PASSWORD
docker compose exec -e ADMIN_EMAIL -e ADMIN_PASSWORD core node dist/create-admin.js
```

Jalankan browser test dari root repository:

```sh
pnpm --dir tests/e2e install --frozen-lockfile
pnpm --dir tests/e2e exec playwright install chromium
export E2E_BASE_URL=http://localhost:3000
export E2E_ADMIN_EMAIL="$ADMIN_EMAIL" E2E_ADMIN_PASSWORD="$ADMIN_PASSWORD"
export E2E_COMPOSE_PROJECT=wedding-e2e
# Gunakan project Compose ini sejak provisioning, APP_ORIGIN=$E2E_BASE_URL,
# serta SMTP_OUTBOX_KEY sintetis yang sama di core dan shell tes. Jangan set SMTP_HOST.
pnpm --dir tests/e2e test
```

Pilih Chromium alternatif dengan `E2E_CHROMIUM_PATH`. Jika memakai reverse proxy, gunakan URL HTTPS frontend. Tes membuat pelanggan, order, RSVP, dan ucapan unik; jangan arahkan ke database produksi. Jalankan tes ini secara lokal dengan migrasi dan kredensial sementara.

Untuk CI, job Playwright dipasang pada runner `ubuntu-24.04` (bukan `ubuntu-latest`): Playwright `1.57.0` belum mendukung instalasi Chromium pada Ubuntu 26.04. Pengujian lokal tetap bisa memakai OS yang didukung versi Playwright terpasang.

### Database runtime security boundary
`infra/deploy/database-access.sh provision` menerapkan grant eksplisit untuk tabel yang digunakan tiap domain; default grant ke tabel/sekuens baru tidak diteruskan. `verify-boundary` memeriksa privilege role, membership, ownership dan akses di luar allowlist. `make verify PRODUCT=wedding` memeriksa keempat domain. Kontrak ini tidak mengaktifkan RLS tenant; pemetaan order/customer dan akses publik/worker tetap memerlukan implementasi dan integration test tersendiri.
