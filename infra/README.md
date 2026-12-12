# Infrastruktur MUMIX

Panduan lintas produk; konfigurasi, Makefile, Compose dan Dockerfile terkini tetap otoritatif. Untuk detail spesifik lihat README produk.

## Standar arsitektur platform

Arsitektur yang disetujui: modular monolith per produk, dengan worker terpisah hanya untuk pekerjaan berat Wedding. Shared SMTP dan Design System tetap library/source; scanner tetap service bersama. Jangan menambah Redis, service auth, atau container kosong untuk menyamakan jumlah container.

| Produk | Container reguler |
| --- | --- |
| Landing | frontend |
| Wedding | frontend, worker media, postgres, redis-queue, minio |
| Order, Booking, Cash | frontend, postgres, minio per produk |
| Shared | scanner |

Total 16 container reguler. Profil provisioning dijalankan saat dibutuhkan.

- Isolasi: database, volume, storage, role, secret dan lifecycle rilis tetap per produk; hanya frontend pada proxy. Worker Wedding tetap memiliki limit dan jaringan privat terpisah.
- Runtime: logging driver local dengan rotation 10 MB × 3; healthcheck service persisten; proses non-root dan hardening sesuai kebutuhan yang sudah diuji. CPU/RAM tetap konfigurasi operator, tidak diubah oleh standar ini. Gunakan image immutable/pinned setelah identitas engine aktif diverifikasi; jangan mengganti engine pada volume existing hanya untuk keseragaman.
- Rilis: Makefile sebagai entry point; cek readiness, migrasi kompatibel, backup/restore terverifikasi dan rollback per produk. Jangan deploy ulang service tidak terdampak tanpa alasan. CI Light memeriksa source contract, bukan bukti runtime/build.
- Backup dan observability: standar bersama, data serta log tetap terisolasi. Verifikasi restore dengan database dan objek yang konsisten sebelum perubahan stateful.

Wedding menggunakan satu proses Node untuk Next.js dan empat API domain. Prosedur cutover, sesi dan batas rollback tersedia di [runbook Wedding](../apps/wedding/README.md#topologi-service-wedding). Arsip sebelum migrasi mengikuti [runbook backup](deploy/MIGRATION-BACKUPS.md).

## Operasi produk dari root monorepo

Jalankan `make <operasi> PRODUCT=<landing|wedding|cash|order|booking>` dari root checkout rilis yang direview. CLI menargetkan satu produk per perintah. `config` menginisialisasi konfigurasi privat bila instalasi kosong dan memvalidasi konfigurasi, `status` menampilkan service, `verify` memeriksa layanan existing (tambahkan `VERIFY_PUBLIC=1` untuk HTTP 200 pada health dan root domain publik), dan `build` membentuk image dari context produk. `deploy` dan `update` menjalankan validasi, build bila diperlukan, rollout, dan verifikasi internal; `restart` dan `rollback` memverifikasi layanan setelah operasi. Untuk pemeriksaan HTTPS publik, jalankan `make verify PRODUCT=<produk> VERIFY_PUBLIC=1` secara terpisah.

| Operasi | Landing | Wedding | Cash |
| --- | --- | --- | --- |
| `build` | Compose `build frontend`. | Build image runtime, provisioning dan migrasi melalui skrip build Wedding. | `infra/build.sh` membentuk pasangan image sesuai SHA checkout. |
| `update` | Build dan rollout frontend dari checkout saat ini. | Deploy ulang dari checkout saat ini dengan lock, migrasi, guard snapshot, dan health yang sama dengan update existing. | Build pasangan image jika belum tersedia lalu operasi `infra/ops.py` dengan state existing. |
| `restart` | Hanya container frontend existing, dengan cek health. | Hanya worker dan frontend existing setelah guard volume/proyek. | Hanya frontend existing yang cocok dengan image rilis sehat, memakai lock operator dan cek readiness. |
| `rollback` | Berikan `ROLLBACK_IMAGE` berupa tag yang dicetak saat deploy/update. Tag memuat ID image yang harus cocok dengan image lokal. | Berikan `ROLLBACK_REVISION` berupa SHA penuh monorepo dengan image Wedding yang masih tersimpan dan riwayat migrasi identik. | Gunakan pasangan rilis sehat terdahulu yang dipilih guard operator. Histori migrasi dan image ID diperiksa. |

`update` dari root memakai checkout yang sudah dipilih operator. Untuk menghindari restart pada perubahan produk lain, berikan `DEPLOYED_REVISION=<SHA rilis aktif>` yang tercatat. Jika tree produk dan implementasi bersama (`packages`, `design-system`, `infra`, `Makefile`) identik, perintah keluar sebelum operasi Docker. Landing dan Wedding mengunci operasi root per produk. Cash memakai `ops.lock` di state lokal; gunakan checkout produksi permanen dan jangan menjalankan project yang sama dari checkout lain dengan lock berbeda. Gunakan satu entry point operasi per project selama perubahan berlangsung.

### Instalasi dan pemeliharaan

```sh
make config PRODUCT=cash
make deploy PRODUCT=cash
make status PRODUCT=cash
make verify PRODUCT=cash VERIFY_PUBLIC=1
```

Ganti `cash` dengan produk yang sesuai; untuk Order/Booking ikuti README masing-masing. Build terpisah bersifat opsional; Landing memakai cache Compose, Wedding tag tree, Cash pasangan image sesuai SHA. Untuk Cash dengan artefak image terverifikasi, gunakan `CASH_BUILD=0` agar rollout tidak build di VPS. Cash tetap membutuhkan anggaran CPU/memori dan konfigurasi operator di `apps/cash/.env` (0600), sedangkan state rilis otomatis dibuat di `apps/cash/.state/cash` (0700), tanpa sudo; config pertama membuat file privat dan berhenti sampai nilai wajib diisi. Ingress produksi Cash ditetapkan di Compose ke network `proxy`, tanpa parameter env baru. Pastikan NPM terhubung ke network `proxy`; konfigurasi existing tidak ditimpa. Wedding membuat secret hanya pada instalasi kosong; periksa ADMIN_WA. Config tidak menjalankan container. Wedding, Cash, Order dan Booking melakukan bootstrap admin saat deploy; Cash meminta kredensial hanya jika admin belum ada. Target admin tetap tersedia sebagai cadangan. Update dari root memakai revisi yang sudah dipilih operator.

### Sebelum rollout dan rollback

1. Cocokkan project Compose, label container, network, mount, state operator, identitas volume serta image rilis lama. Jaga checkout dan konfigurasi lama. Pindahkan konfigurasi privat dengan cara yang disetujui. Jalankan `make config` dan `make status` untuk produk yang dipilih.
2. Untuk Wedding dan Cash, verifikasi histori schema, identitas data dan backup yang bisa dipulihkan. Latih workflow media, session, role, nama DNS dan rollback pada salinan terisolasi. Pakai package image yang sudah diverifikasi untuk Cash, dan catat ID semua image sebelum cutover.
3. Untuk Landing, simpan tag `landing-frontend:rollback-<id>` yang dicetak oleh CLI. Rollback memakai ID lokal itu dan melakukan cek health dan redirect setelah pergantian. Untuk container existing dalam project `landing`, CLI menyimpan ID image sebelum membangun image baru. Untuk transisi satu kali dari project `mumix`, ikuti [prosedur cutover Landing](../apps/landing/README.md#transisi-dari-container-lama); container lama tidak dihapus otomatis.
4. Untuk Wedding, rollback otomatis dibatasi pada kandidat monorepo dengan Compose, template ENV, definisi Redis/MinIO, schema dan migrasi yang sama. CLI membandingkan histori dan checksum pada empat database, memastikan image sudah ada, lalu mengganti container aplikasi. Frontend tetap berhenti bila smoke katalog gagal. Jika guard menolak atau target berada di checkout lama, gunakan prosedur pemulihan di runbook Wedding setelah review.
5. Untuk Cash, gunakan state operator dan `release.json` existing. Jika histori schema berbeda, ikuti prosedur perbaikan maju atau restore terisolasi dan rekonsiliasi sesuai runbook Cash. Pertahankan ingress masing-masing saat mengembalikan image.

Perubahan production memerlukan persetujuan pemilik. Jangan memakai fresh deploy sebagai pemulihan state yang hilang. Pertahankan volume dan image terdahulu selama periode rollback. [Konfigurasi Compose](#konfigurasi-compose-per-produk) · [Runbook Wedding](../apps/wedding/README.md) · [Runbook Cash](../apps/cash/README.md)

### Perintah operator bersama

- `make admin PRODUCT=wedding` atau `make admin PRODUCT=cash`: bootstrap melalui prompt tersembunyi dan kebijakan password masing-masing produk, menggunakan image rilis aktif dan pemeriksaan schema. Landing tidak memiliki akun admin. Wedding tetap membuat admin pada deploy awal; Cash menggunakan target admin sesudah deploy sehat. Tidak ada reset password otomatis.
- `make logs PRODUCT=<produk>`: tampilkan 100 baris terakhir per service tanpa follow. Perlakukan output sebagai data operasional privat.
- `make images PRODUCT=<produk>`: inventaris tag dan ID image lokal milik produk, termasuk tag lama untuk rollback. Nama image existing tidak diubah agar rollback tetap tersedia.

### Resource runtime

`make resources PRODUCT=<landing|wedding|cash|order|booking>` reads the effective production Compose CPU/memory values from the product configuration, locks its existing operator, and applies changed positive limits to existing running containers with available Docker healthchecks healthy, plus native application readiness checks for Cash, Order and Booking. It does not build, migrate, recreate, restart, or change volumes. `make help` lists the command. Set `<SERVICE>_CPUS` and `<SERVICE>_MEMORY` (e.g. `FRONTEND_CPUS=1.5`, `FRONTEND_MEMORY=768m`) in `apps/<product>/.env` (0600); Landing may copy its resource-only template. Order/Booking accept their existing private stack.env if .env is absent; never create a new secret file for an existing stack. Move the original file only when no operator is running and no .env exists. Legacy keys are accepted; use the new names for new configurations. Wedding uses `WEDDING_NODE_CPUS` and `WEDDING_WORKER_CPUS` as fallbacks for frontend and worker respectively. Explicit service values take precedence. Existing unlimited Wedding data services remain unlimited unless configured. Removing an active limit by clearing its variable is rejected by resources; use a reviewed rollout instead.

CPU/memory must fit daemon capacity individually; the sum of ceilings is not a reservation. Keep headroom for the OS and other products. A memory decrease below reported current usage is rejected; a decrease may still cause OOM, so schedule a quiet period. If a finite memory+swap limit exists, the previous swap allowance is retained. Changes are not transactional across containers: a Docker error stops the operation, reports partial application, and can be retried after inspection. Check `make verify PRODUCT=<product>` and `docker stats --no-stream` after changing limits. The command does not alter release records or Compose identity. Revert values in .env and rerun to restore positive previous limits. The next Compose rollout may recreate services to reconcile configuration labels.

### Pemulihan admin

Dari root, jalankan `make reset-password PRODUCT=wedding` (atau `cash`, `order`, `booking`) pada terminal privat. Masukkan email/username admin aktif, password baru dan konfirmasi; password dikirim via stdin, bukan argv. Sesi lama dicabut. Target tidak membuat akun, mengaktifkan akun nonaktif atau mereset pelanggan; `make admin` hanya bootstrap. Gunakan checkout dan rilis yang mendukung target; update produk dahulu bila belum cocok. Landing tidak memiliki admin. Tidak ada migrasi/restart khusus saat reset.

### SMTP pelanggan

1. Dari root checkout produksi yang akan dipakai untuk operasi, jalankan `make smtp-config`. Masukkan Google App Password untuk `cs.mumix@gmail.com` melalui prompt tersembunyi. `.env.smtp` menyimpan konfigurasi Gmail `smtp.gmail.com:587` dengan STARTTLS wajib dan verifikasi sertifikat. `.env.smtp.wedding`, `.env.smtp.order`, `.env.smtp.booking`, dan `.env.smtp.cash` masing-masing berisi kunci outbox 256-bit yang berbeda. Cadangkan kelima file dengan secret store operator. Semua file wajib dimiliki user operator, berupa regular file, dan memiliki mode `0600`.
2. Jalankan `make smtp-verify` untuk menguji TLS dan autentikasi dari host. Siapkan backup terverifikasi dan ikuti persetujuan migrasi produk sebelum menjalankan `make deploy PRODUCT=<produk>` pada stack baru atau `make update PRODUCT=<produk>` pada stack existing. Operasi rollout memeriksa kelengkapan file serta format nilai sebelum Docker Compose memuat konfigurasi. Compose hanya menerima lokasi file saat membuat ulang backend akun dari entry point operator. Jangan arahkan diagnostik Compose atau fixture pengujian ke kelima file produksi.
3. Jalankan `make verify PRODUCT=<produk>` dan `make smtp-verify PRODUCT=<produk>` dari root. Pemeriksaan SMTP berjalan di container `wedding-frontend`, `order-frontend`, `booking-frontend`, atau `cash-frontend` dan menguji koneksi serta autentikasi yang digunakan worker. Pastikan container tersebut dapat membuat koneksi keluar ke Gmail TCP 587. Wedding menggunakan bridge keluar khusus `smtp_egress` tanpa publikasi port. Tiga produk Next.js menggunakan network `front` yang sudah tersedia.
4. Uji delivery secara eksplisit dari lingkungan yang diizinkan dengan `SMTP_TEST_TO=<alamat-inbox-uji> make smtp-verify PRODUCT=<produk>`. Jika server menerima pesan, konfirmasikan secara terpisah bahwa pesan muncul di inbox uji. Uji pembuatan pelanggan, pengaturan kata sandi, dan reset pada tenant uji melalui login produk. Verifikasi tertulis harus mencatat produk, revisi, status outbox, dan hasil inbox tanpa menyalin token atau alamat pelanggan ke log.

Untuk pembatasan berdasarkan IP pelanggan, gunakan ingress tepercaya yang menimpa `X-Real-IP` dan blokir akses langsung ke backend. Pada `.env` produk gunakan `TRUST_INGRESS_REAL_IP=true` untuk Wedding serta `TRUST_PROXY_IP=yes` untuk Order, Booking, dan Cash bila kedua kondisi tersebut terpenuhi. Tanpa IP tepercaya, permintaan pemulihan berbagi batas per-IP sebagai perlindungan konservatif.

Saat mengganti App Password, jalankan `make smtp-config`, lalu jalankan `env -u DEPLOYED_REVISION make update PRODUCT=<produk>` dan `make smtp-verify PRODUCT=<produk>` untuk setiap produk. Perintah update memuat ulang konfigurasi runtime pada revisi yang sama. `make smtp-config` mempertahankan kunci enkripsi yang ada. Jika ada file kunci hilang, pulihkan dari cadangan sebelum rollout. Penggantian kunci tidak bisa membuka payload yang masih dienkripsi dengan kunci lama. Pertahankan App Password terpisah dari setiap kunci outbox dan batasi akses Docker pada operator yang berwenang mengelola rahasia runtime.

Rollback mengikuti guard checksum dan histori masing-masing produk. Karena rilis ini menambah migrasi dan akun baru dapat masih menunggu pengaturan kata sandi, gunakan perbaikan maju jika histori berbeda atau image lama tidak mampu melayani state yang sudah ditulis. Pertahankan kunci, database, token dan outbox. Jika pemulihan snapshot diperlukan, jalankan pada stack terisolasi, verifikasi sesi, langganan, dan data sejak snapshot, lalu koordinasikan cutover. Jangan rollback dengan menghapus tabel, mengosongkan volume, atau menerbitkan kata sandi sementara untuk akun yang sedang menunggu setup.

[Nodemailer SMTP](https://nodemailer.com/smtp/) · [Docker Compose env_file](https://docs.docker.com/reference/compose-file/services/#env_file) · [Google App Passwords](https://support.google.com/accounts/answer/185833)

## Konfigurasi Compose per produk

`make config PRODUCT=<produk>` memvalidasi konfigurasi kanonis tanpa mencetak ENV yang sudah di-resolve. Pakai perintah produk di bawah untuk fixture lokal. `make status PRODUCT=<produk>` melihat service pada project terpilih.

| Produk | Compose dan konfigurasi | Identitas dan ingress | Data persisten |
| --- | --- | --- | --- |
| Landing | `apps/landing/docker-compose.yml`. Build statis tanpa kredensial runtime. | Project `landing`. `www.mumix.biz.id` menuju `landing-frontend:8080` pada network `proxy`. Gunakan DNS `landing-frontend`; alias lama dihapus. Ikuti [transisi container lama](../apps/landing/README.md#transisi-dari-container-lama) saat upgrade identitas. | Tanpa volume. |
| Wedding | `apps/wedding/docker-compose.yml`. `.env` dari `.env.example` untuk instalasi baru. Gunakan `.env` existing saat berpindah checkout. | Project `wedding`. `wedding.mumix.biz.id` menuju `wedding-frontend:3000` pada `proxy`. Network privat, alias, serta profile `provision` tetap dikelola produk. | `wedding_postgres_data`, `wedding_redis_app_data`, `wedding_redis_queue_data`, `wedding_minio_data`. |
| Cash | `apps/cash/docker-compose.yml`, `docker-compose.runtime.yml`, dan `docker-compose.prod.yml` (ingress produksi). | Project `cash`, domain `cash.mumix.biz.id`. Ingress `cash-frontend:3000` di network `proxy`; drill/restore memakai runtime terisolasi. | `cash_postgres_data`, `cash_minio_data` (volume `cash_signatures` lama dipertahankan sampai cutover diverifikasi) dan state `apps/cash/.state/cash`. |

Ingress produk memakai `proxy`; empat service penerima upload memakai network internal eksternal `shared_scanner`. Database, sesi, Redis, dan object storage tetap per produk. Shared scanner dikelola terpisah: `make scanner-config`, edit `infra/scanner/.env`, lalu `make scanner-resources` dan `make scanner-verify` ([panduan](scanner/README.md)). Simpan `.env` Wedding dan `.env` Cash di tempat yang disetujui. Gunakan hak akses privat. **Pertahankan credential, volume, project dan state operator saat cutover.**

| Produk | Health yang dipakai | Batas dan log yang berlaku |
| --- | --- | --- |
| Landing | `/healthz` | 0,5 CPU, 128 MiB, 64 PID, log `json-file` rotasi `10m` × `3`. |
| Wedding | Health Compose per service, readiness katalog sebelum ingress pada deploy/update/rollback. | CPU sesuai `WEDDING_*_CPUS`, RAM dan PID sesuai service. Rotasi `json-file` 10m × 3 pada seluruh service termasuk provisioning. |
| Cash | `/api/health/live` dan `/api/health/ready` | CPU/RAM dari state per service dan logging `local` rotasi `10m` × `3` pada seluruh service overlay production termasuk provisioning. |

Validasi fixture Wedding dari direktori produknya dengan `docker compose --env-file .env.example --profile provision config --quiet`. Untuk Cash ikuti [runbook operator](../apps/cash/README.md) dan gunakan state sintetis privat. Landing memvalidasi langsung dengan `docker compose config --quiet`. [Prosedur deployment dan rollback](#operasi-produk-dari-root-monorepo)

## Standar build container MUMIX

| Penggunaan | Image dan digest |
| --- | --- |
| Build dan runtime Node Wedding, termasuk image migrasi | `node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530` |
| Stage Node untuk build dan operator Cash | `node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530` |
| Build Landing | `node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5` |
| Runtime Landing | `nginx:stable-alpine@sha256:f0727776f9401cbf050049551a438f4a5343b007220b14c9432af54a0bb9a849` |

Docker dapat memakai layer yang sama untuk digest Node Bookworm pada platform yang sama. Setiap Dockerfile menyimpan pin agar produk tetap dapat dibangun dari context masing-masing. Cache package tetap terpisah per produk. Wedding berbagi cache pnpm di dalam produk dan memakai image backend yang sama untuk backend dan worker. Instalasi memakai `npm ci` di Landing/Cash dan `pnpm install --frozen-lockfile` pada CI Wedding. Simpan lockfile per produk atau per service sesuai baseline.

Landing memakai Node Alpine (musl) saat build dan Nginx saat runtime. Cash memakai runtime Chainguard `glibc-dynamic` dengan user `65532:65532`. Wedding memakai runtime Wolfi dengan FFmpeg pada frontend dan worker. PostgreSQL 16 Alpine di Wedding, PostgreSQL 17 Bookworm di Cash, distribusi MinIO masing-masing, Redis dan ClamAV mengikuti baseline produk. Layer base dan cache build menyimpan artefak build. State runtime berada di service dan volume masing-masing.

Untuk perubahan pin berikutnya, catat manifest platform yang digunakan, lalu uji native modules, engine Prisma, build, startup dan hardening pada produk yang memakai image tersebut. Pertahankan context build mandiri dan image rilis terdahulu untuk rollback.

### Order dan Booking
Gunakan [Order](../apps/order/README.md) dan [Booking](../apps/booking/README.md) untuk konfigurasi, migrasi, ingress, resource, rollback, release gate dan batas rilis. Makefile root mendukung keduanya, termasuk bootstrap/reset admin, resources, logs dan images.

## Kontrak nama instalasi bersih

Project: `shared`, `landing`, `wedding`, `order`, `booking`, `cash`. Container, service dan image menggunakan kebab-case; network dan volume menggunakan snake_case. Produksi memakai satu `shared-scanner`, dua network (`shared_scanner`, `shared_scanner_updates`), volume `shared_scanner_signatures`. Order memakai `order_postgres_data` dan `order_minio_data`, Booking memakai `booking_postgres_data` dan `booking_minio_data`. Tidak ada Published Ports untuk seluruh service produksi, termasuk frontend, PostgreSQL, MinIO, Redis dan ClamAV. NPM memakai hostname container dan port internal pada network `proxy`. Guard memeriksa model Compose produksi yang telah di-resolve sebelum rollout; port loopback hanya untuk development, CI dan drill/restore terisolasi. Nama volume baru tidak memindahkan data; hentikan operasi jika ditemukan state lama, gunakan backup dan cutover yang telah diverifikasi, jangan prune global. Shared development memakai project `shared-dev`, terpisah dari produksi.

### Perubahan email pelanggan

Admin platform dapat mengganti email akun pelanggan aktif tanpa mengganti UUID atau langganan. Verifikasi alamat baru bersama pelanggan sebelum konfirmasi. Perubahan mencabut sesi dan token sebelumnya secara transaksional, menonaktifkan kata sandi lama, serta menjadwalkan tautan pengaturan ke email baru dan notifikasi tanpa token ke email lama melalui antrean independen terenkripsi. Antrean notifikasi memiliki lease, maksimal empat percobaan dan kedaluwarsa 24 jam. Akun yang ditangguhkan harus dipulihkan secara terpisah; perubahan email tidak memulihkan akses secara otomatis. Migrasi username lama Order/Booking tetap tersedia.

### Diagnosis dan monitoring operasional

Tidak ada target Makefile tambahan. Utilitas berikut dijalankan langsung dari root repository bila diperlukan; alur Makefile existing tetap sama.

`python3 -B infra/deploy/doctor.py all` dari root repository, atau pilih satu produk. Tambahkan `--public` untuk probe HTTPS tanpa redirect. JSON mencatat identitas service, health, OOM flag, restart count, published port bindings, image ID, kapasitas filesystem checkout, MemAvailable host, dan usia marker backup seluruh produk dinamis. Scanner diperiksa sekali bila produk dinamis dipilih. Exit 1 jika ada FAIL; WARN perlu ditinjau (restart historis, healthcheck tidak tersedia atau marker backup hilang/kedaluwarsa 24 jam). Tidak menjalankan Compose up, exec, migrasi, restart, backup, cleanup, SMTP atau pembacaan secret/log. Probe bukan pengganti `make verify`, pemeriksaan filesystem Docker terpisah atau restore drill.

`python3 -B infra/deploy/doctor.py all --public --strict` menambahkan probe HTTPS dan mode strict (exit 1 untuk WARN/FAIL). Gunakan scheduler eksternal yang telah diotorisasi, misalnya n8n melalui SSH terbatas; jangan memberikan Docker socket atau secret produk ke n8n. Notifikasi berdasarkan perubahan status atau interval reminder yang dipilih operator. Belum ada scheduler, pengiriman alert, atau self-healing otomatis.

### Audit rilis dan backup

`python3 -B infra/deploy/platform-audit.py release-status all` membaca record rilis Order, Booking dan Cash; Landing/Wedding melaporkan WARN karena memakai guard native. `python3 -B infra/deploy/platform-audit.py backup-status all` menampilkan bukti backup existing. `python3 -B infra/deploy/platform-audit.py backup-verify all` memeriksa SHA-256 arsip migrasi PostgreSQL dan arsip lokal default DB+objek Cash/Order/Booking, termasuk manifest, checksum payload dan setiap objek, tanpa ekstraksi ke filesystem. Arsip lokal Order/Booking yang dirujuk marker wajib tersedia. Arsip Cash offsite/custom tetap WARN bila audit tidak dapat membuktikannya. Pemeriksaan byte bukan bukti restore atau rekonsiliasi referensi bisnis. Jalankan checksum besar pada jam sepi.

`(cd apps/cash && python3 -B infra/ops.py backup)` menggunakan operator Cash existing; pastikan konfigurasi project produksi cash, tanpa override CASH_PROJECT/CASH_STATE_ROOT. `(cd apps/order && python3 -B infra/ops.py backup)` atau `(cd apps/booking && python3 -B infra/ops.py backup)` memakai lock dan verify native; frontend berhenti sementara untuk capture DB dan objek, pg_restore membaca dump penuh, lalu container asli dinyalakan kembali sebelum pengemasan akhir. Marker diperbarui hanya sesudah readiness native lulus. Jika gagal, marker lama dipertahankan; arsip yang diterbitkan tetapi belum tercatat perlu ditinjau operator. Arsip lokal privat berada di `.state/<product>/backups` (Cash mendukung konfigurasi lokasi/offsite existing). Jalankan dalam maintenance window. Wedding masih memerlukan snapshot lintas database, media dan antrean. Backup secret/role, retensi dan penjadwalan lintas produk belum lengkap. Jangan menjadwalkan backup/restore otomatis sebelum uji disposable; jika terinterupsi, periksa status dan pulihkan frontend melalui operator native, jangan hapus state.

### Export backup terenkripsi

`python3 -B infra/deploy/backup-export.py order --archive /absolute/archive.tar --destination /absolute/private/mount --recipient FULL_GPG_FINGERPRINT` mendukung Cash/Order/Booking. Tujuan harus sudah tersedia, privat, milik operator dan pada filesystem berbeda. Arsip diverifikasi, dienkripsi ke fingerprint eksplisit dengan GPG existing, dipublikasikan tanpa overwrite dan checksum ciphertext diperiksa ulang. Tidak memasang paket atau mount, menghapus sumber, atau mengirim ke endpoint default. Filesystem berbeda bukan bukti lokasi geografis offsite; operator menyediakan mount offsite/transport terotorisasi dan menguji dekripsi/restore. Cash tetap mendukung SFTP existing. Tidak ada retensi/purge otomatis.

### Restore drill PostgreSQL (Order/Booking)

Pada host disposable nonproduksi, salin arsip privat, siapkan engine PostgreSQL yang cocok dan sudah ada lokal, lalu jalankan `DRILL_CONFIRM=1 python3 -B infra/deploy/restore-drill.py order --archive /absolute/archive.tar --image sha256:IMAGE_ID` (atau Booking). Image ditentukan dengan immutable ID. Container sementara berjalan sebagai user OS `postgres`, menggunakan network none, tanpa volume/mount produksi, tanpa port/secret, batas 768 MiB/0.5 CPU, auto-remove dan cleanup berdasarkan label unik. Drill membandingkan histori migrasi setelah pg_restore dan memeriksa checksum objek, bukan restore MinIO, rekonsiliasi bisnis atau pengujian aplikasi. Belum ada bukti runtime pada engine aktual; jangan menganggap sebagai RTO penuh. Cash tetap memiliki restore native terisolasi.

### Cleanup tag rilis

`python3 -B infra/deploy/cleanup.py all` adalah dry-run. Order/Booking memerlukan record aktif/previous valid, operator lock, tidak ada pending rollout, dan identitas frontend cocok. Image semua container (termasuk stopped dan lintas project) serta image aktif/previous dilindungi. `python3 -B infra/deploy/cleanup.py order --apply` (atau Booking) hanya menghapus tag frontend lama yang lolos pemeriksaan ulang, tanpa force/prune parent. Jalankan pada jam sepi setelah review dry-run. Tidak menghapus engine/operator image, backup, volume, build cache atau resource proyek lain. Landing/Wedding/Cash belum didukung; WARN bukan izin cleanup. Inspeksi kegagalan parsial sebelum retry.

### Standar keamanan database (acuan Cash)

Untuk setiap database multi-tenant: role migrator terpisah dari runtime control, tenant dan public sesuai kebutuhan; tidak ada runtime SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION atau membership migrator; grant eksplisit; tenant context transaction-local dari identitas terotorisasi; RLS ENABLE/FORCE dengan USING/WITH CHECK pada tabel tenant; default deny tanpa scope; resolver publik sempit; audit append-only; composite FK lintas tenant bila relevan. Uji pada role runtime aktual: no context, cross-tenant read/write, reuse koneksi, control tidak dapat mengakses tabel transaksi, public projection, login/recovery, dan migrasi dari versi sebelumnya. Jangan menyalin skema Cash atau menggabungkan database produk.

Cash menjadi baseline. Order sudah terpisah control/tenant dan migrasi FORCE RLS memperjelas batas owner. Booking 0017 melindungi tabel bisnis dengan role runtime tunggal; pemisahan control/tenant/public dan narrow resolvers masih diperlukan agar setara Cash. Wedding memiliki 4 database per domain (auth/order/invitation/media), namun audit 41 migrasi Prisma tidak menemukan RLS. Sebelum menyalakan policy, petakan kepemilikan invitation/order/media dan identitas lintas domain; tambahkan tenant key yang stabil lewat migrasi aditif/backfill yang memverifikasi orphan, gunakan resolver terotorisasi untuk undangan publik dan worker media, kemudian implementasikan role/grant/policy per domain serta uji isolasi tenant dan seluruh lifecycle. Tidak boleh mengaktifkan policy yang memblokir data existing atau mengandalkan bypass runtime. Landing tidak memiliki database. Status deployment aktual harus dibuktikan dari runtime, bukan hanya file migration.

`python3 -B infra/deploy/database-security.py all` (atau satu produk) memeriksa katalog PostgreSQL aktual dari container produksi yang identitasnya diverifikasi, dengan transaksi READ ONLY. Melaporkan role berprivilege tinggi, role membership, schema CREATE, owner, ENABLE/FORCE RLS, jumlah policy serta direct grants pada tabel bisnis yang terdaftar. Tidak membaca row pelanggan, secret, URL atau isi policy, tidak mengubah database. Exit 1 jika kontrak belum terpenuhi; Booking dan Wedding tetap FAIL pada role-separation sampai boundary terpisah benar-benar tersedia. Ini baseline diagnostik, bukan bukti isolasi runtime dan bukan gate otomatis rollout. Jalankan uji perilaku tenant dan seluruh gate sebelum menyatakan setara Cash.

Wedding: provisioning runtime sekarang mencabut blanket/default DML grant dan menggunakan allowlist tabel per domain, view notification read-only, tanpa schema/database CREATE/TEMP. Verifikasi boundary setelah provisioning dan pada `make verify PRODUCT=wedding` memeriksa role, membership, ownership, grant tabel di luar kontrak dan privilege TRUNCATE/REFERENCES/TRIGGER. Penambahan tabel baru harus memperbarui allowlist; fungsi dan trigger existing tidak diubah. Ini hardening grants, bukan RLS tenant dan bukan pemisahan control/tenant/public.

Verifikasi domain publik melalui jalur existing `make verify PRODUCT=<produk> VERIFY_PUBLIC=1` menggunakan satu implementasi `infra/deploy/public_health.py`. Seluruh produk memeriksa health dan homepage melalui HTTPS tanpa redirect; Order/Cash memerlukan JSON `status: ok`, Booking memerlukan boolean `ok: true`, Landing/Wedding mempertahankan kontrak HTTP 200 existing. Doctor memakai probe readiness yang sama. Tidak ada perubahan endpoint atau target Makefile.

Penyimpanan record rilis dan marker backup Cash/Order/Booking memakai publikasi atomik yang sama (`operator_state.py`), file privat 0600, fsync file dan direktori, menolak symlink/target tidak privat. Format record dan lock per produk tetap independen. Arsip lokal dan restore Cash menggunakan verifier checksum DB/objek yang sama dengan Order/Booking dan memvalidasi bucket serta manifest Cash; arsip Cash legacy tetap diterima. Pengiriman offsite Cash memvalidasi staged object inventory sebelum enkripsi; dump PostgreSQL dibaca penuh, bukan sekadar TOC. Ini tidak menggantikan restore drill aktual.

Shared Platform Core: token acak 256-bit, SHA-256 digest, pembanding secret berformat hex, dan jalur verifikasi kata sandi akun tidak dikenal berasal dari `packages/shared-platform/security.mjs` dan dipakai keempat produk database melalui salinan build-context terverifikasi CI. Encoding token, cookie, database, sesi, serta parameter Argon2 existing tidak diubah; penyamaan parameter hashing memerlukan uji beban dan persetujuan kapasitas, bukan perubahan resource diam-diam. Landing tidak mempunyai auth. Shared auth lifecycle dan otorisasi database tetap memerlukan pengujian runtime tersendiri.
