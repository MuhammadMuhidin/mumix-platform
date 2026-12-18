# Infrastruktur MUMIX

Pemetaan nama publik ke ID operasional: Kas = `cash`, Resto = `order`, Reservasi = `booking`, Kos = `kos`, Laundry = `laundry`, Absen = `absen`. Nama lama yang muncul pada perintah, nama role, service, volume, job dan path adalah identitas teknis, bukan merek publik. Jangan mengganti identifier dengan nama publik saat menjalankan runbook.

Panduan lintas produk; konfigurasi, Makefile, Compose dan Dockerfile terkini tetap otoritatif. Untuk detail spesifik lihat README produk.

## Standar arsitektur platform

Arsitektur yang disetujui: modular monolith per produk. Shared SMTP dan Design System tetap library/source; scanner tetap service bersama. Jangan menambah Redis, service auth, atau container kosong untuk menyamakan jumlah container.

| Produk | Container reguler |
| --- | --- |
| Landing | frontend |
| Order, Booking, Cash | frontend, postgres, minio per produk |
| Kos, Laundry, Absen | frontend, postgres per produk; dokumen dihasilkan on-demand |
| Shared | scanner |

Total 11 container reguler. Profil provisioning dijalankan saat dibutuhkan.

- Isolasi: database, volume, storage, role, secret dan lifecycle rilis tetap per produk; hanya frontend pada proxy.
- Runtime: logging driver local dengan rotation 10 MB × 3; healthcheck service persisten; proses non-root dan hardening sesuai kebutuhan yang sudah diuji. CPU/RAM tetap konfigurasi operator, tidak diubah oleh standar ini. Gunakan image immutable/pinned setelah identitas engine aktif diverifikasi; jangan mengganti engine pada volume existing hanya untuk keseragaman.
- Rilis: Makefile sebagai entry point; cek readiness, migrasi kompatibel, backup/restore terverifikasi dan rollback per produk. Jangan deploy ulang service tidak terdampak tanpa alasan. Pemeriksaan statis bukan bukti runtime/build; gunakan Full CI WSL.
- Backup dan observability: standar bersama, data serta log tetap terisolasi. Verifikasi restore dengan database dan objek yang konsisten sebelum perubahan stateful.

Arsip sebelum migrasi mengikuti [runbook backup](deploy/MIGRATION-BACKUPS.md).

## Operasi produk dari root monorepo

Jalankan `make <operasi> PRODUCT=<landing|cash|order|booking|kos|laundry|absen>` dari root checkout rilis yang direview. CLI menargetkan satu produk per perintah. `config` menginisialisasi konfigurasi privat bila instalasi kosong dan memvalidasi konfigurasi, `status` menampilkan service, `verify` memeriksa layanan existing (tambahkan `VERIFY_PUBLIC=1` untuk HTTP 200 pada health dan root domain publik), dan `build` membentuk image dari context produk. `deploy` dan `update` menjalankan validasi, build bila diperlukan, rollout, dan verifikasi internal; `restart` dan `rollback` memverifikasi layanan setelah operasi. Untuk pemeriksaan HTTPS publik, jalankan `make verify PRODUCT=<produk> VERIFY_PUBLIC=1` secara terpisah.

| Operasi | Landing | Cash |
| --- | --- | --- |
| `build` | Compose `build frontend`. | `infra/build.sh` membentuk pasangan image sesuai SHA checkout. |
| `update` | Build dan rollout frontend dari checkout saat ini. | Build pasangan image jika belum tersedia lalu operasi `infra/ops.py` dengan state existing. |
| `restart` | Hanya container frontend existing, dengan cek health. | Hanya frontend existing yang cocok dengan image rilis sehat, memakai lock operator dan cek readiness. |
| `rollback` | Berikan `ROLLBACK_IMAGE` berupa tag yang dicetak saat deploy/update. Tag memuat ID image yang harus cocok dengan image lokal. | Gunakan pasangan rilis sehat terdahulu yang dipilih guard operator. Histori migrasi dan image ID diperiksa. |

`update` dari root memakai checkout yang sudah dipilih operator. Untuk menghindari restart pada perubahan produk lain, berikan `DEPLOYED_REVISION=<SHA rilis aktif>` yang tercatat. Jika tree produk dan implementasi bersama (`packages`, `design-system`, `infra`, `Makefile`) identik, perintah keluar sebelum operasi Docker. Landing mengunci operasi root per produk. Cash memakai `ops.lock` di state lokal; gunakan checkout produksi permanen dan jangan menjalankan project yang sama dari checkout lain dengan lock berbeda. Gunakan satu entry point operasi per project selama perubahan berlangsung.

### Instalasi dan pemeliharaan

```sh
make config PRODUCT=cash
make deploy PRODUCT=cash
make status PRODUCT=cash
make verify PRODUCT=cash VERIFY_PUBLIC=1
```

Ganti `cash` dengan produk yang sesuai; untuk Order/Booking ikuti README masing-masing. Build terpisah bersifat opsional; Landing memakai cache Compose, Cash pasangan image sesuai SHA. Untuk Cash dengan artefak image terverifikasi, gunakan `CASH_BUILD=0` agar rollout tidak build di VPS. Cash tetap membutuhkan anggaran CPU/memori dan konfigurasi operator di `apps/cash/.env` (0600), sedangkan state rilis otomatis dibuat di `apps/cash/.state/cash` (0700), tanpa sudo; config pertama membuat file privat dan berhenti sampai nilai wajib diisi. Ingress produksi Cash ditetapkan di Compose ke network `proxy`, tanpa parameter env baru. Pastikan NPM terhubung ke network `proxy`; konfigurasi existing tidak ditimpa. Config tidak menjalankan container. Kas, Resto, Reservasi, Kos, Laundry dan Absen melakukan bootstrap admin saat deploy; Cash meminta kredensial hanya jika admin belum ada. Target admin tetap tersedia sebagai cadangan. Update dari root memakai revisi yang sudah dipilih operator.

### Sebelum rollout dan rollback

1. Cocokkan project Compose, label container, network, mount, state operator, identitas volume serta image rilis lama. Jaga checkout dan konfigurasi lama. Pindahkan konfigurasi privat dengan cara yang disetujui. Jalankan `make config` dan `make status` untuk produk yang dipilih.
2. Untuk produk database, verifikasi histori schema, identitas data dan backup yang bisa dipulihkan. Latih workflow media, session, role, nama DNS dan rollback pada salinan terisolasi. Pakai package image yang sudah diverifikasi untuk Cash, dan catat ID semua image sebelum cutover.
3. Untuk Landing, simpan tag `landing-frontend:rollback-<id>` yang dicetak oleh CLI. Rollback memakai ID lokal itu dan melakukan cek health dan redirect setelah pergantian. Untuk container existing dalam project `landing`, CLI menyimpan ID image sebelum membangun image baru. Untuk transisi satu kali dari project `mumix`, ikuti [prosedur cutover Landing](../apps/landing/README.md#transisi-dari-container-lama); container lama tidak dihapus otomatis.
4. Untuk Cash, gunakan state operator dan `release.json` existing. Jika histori schema berbeda, ikuti prosedur perbaikan maju atau restore terisolasi dan rekonsiliasi sesuai runbook Cash. Pertahankan ingress masing-masing saat mengembalikan image.

Perubahan production memerlukan persetujuan pemilik. Jangan memakai fresh deploy sebagai pemulihan state yang hilang. Pertahankan volume dan image terdahulu selama periode rollback. [Konfigurasi Compose](#konfigurasi-compose-per-produk) · [Runbook Cash](../apps/cash/README.md)

### Perintah operator bersama

- `make admin PRODUCT=order` atau `make admin PRODUCT=cash`: bootstrap melalui prompt tersembunyi dan kebijakan password masing-masing produk, menggunakan image rilis aktif dan pemeriksaan schema. Landing tidak memiliki akun admin. Cash menggunakan target admin sesudah deploy sehat. Tidak ada reset password otomatis.
- `make logs PRODUCT=<produk>`: tampilkan 100 baris terakhir per service tanpa follow. Perlakukan output sebagai data operasional privat.
- `make images PRODUCT=<produk>`: inventaris tag dan ID image lokal milik produk, termasuk tag lama untuk rollback. Nama image existing tidak diubah agar rollback tetap tersedia.

### Resource runtime

`make resources PRODUCT=<landing|cash|order|booking|kos|laundry|absen>` reads the effective production Compose CPU/memory values from the product configuration, locks its existing operator, and applies changed positive limits to existing running containers with available Docker healthchecks healthy, plus native application readiness checks for Cash, Order and Booking. It does not build, migrate, recreate, restart, or change volumes. `make help` lists the command. Set `<SERVICE>_CPUS` and `<SERVICE>_MEMORY` (e.g. `FRONTEND_CPUS=1.5`, `FRONTEND_MEMORY=768m`) in `apps/<product>/.env` (0600); Landing may copy its resource-only template. Order/Booking accept their existing private stack.env if .env is absent; never create a new secret file for an existing stack. Move the original file only when no operator is running and no .env exists. Legacy keys are accepted; use the new names for new configurations. Removing an active limit by clearing its variable is rejected by resources; use a reviewed rollout instead.

CPU/memory must fit daemon capacity individually; the sum of ceilings is not a reservation. Keep headroom for the OS and other products. A memory decrease below reported current usage is rejected; a decrease may still cause OOM, so schedule a quiet period. If a finite memory+swap limit exists, the previous swap allowance is retained. Changes are not transactional across containers: a Docker error stops the operation, reports partial application, and can be retried after inspection. Check `make verify PRODUCT=<product>` and `docker stats --no-stream` after changing limits. The command does not alter release records or Compose identity. Revert values in .env and rerun to restore positive previous limits. The next Compose rollout may recreate services to reconcile configuration labels.

### Pemulihan admin

Dari root, jalankan `make reset-password PRODUCT=cash` (atau `order`, `booking`) pada terminal privat. Masukkan email/username admin aktif, password baru dan konfirmasi; password dikirim via stdin, bukan argv. Sesi lama dicabut. Target tidak membuat akun, mengaktifkan akun nonaktif atau mereset pelanggan; `make admin` hanya bootstrap. Gunakan checkout dan rilis yang mendukung target; update produk dahulu bila belum cocok. Landing tidak memiliki admin. Tidak ada migrasi/restart khusus saat reset.

### SMTP pelanggan

1. Dari root checkout produksi yang akan dipakai untuk operasi, jalankan `make smtp-config`. Masukkan Google App Password untuk `cs.mumix@gmail.com` melalui prompt tersembunyi. `.env.smtp` menyimpan konfigurasi Gmail `smtp.gmail.com:587` dengan STARTTLS wajib dan verifikasi sertifikat. `.env.smtp.order`, `.env.smtp.booking`, dan `.env.smtp.cash` masing-masing berisi kunci outbox 256-bit yang berbeda. Cadangkan keempat file dengan secret store operator. Semua file wajib dimiliki user operator, berupa regular file, dan memiliki mode `0600`.
2. Jalankan `make smtp-verify` untuk menguji TLS dan autentikasi dari host. Siapkan backup terverifikasi dan ikuti persetujuan migrasi produk sebelum menjalankan `make deploy PRODUCT=<produk>` pada stack baru atau `make update PRODUCT=<produk>` pada stack existing. Operasi rollout memeriksa kelengkapan file serta format nilai sebelum Docker Compose memuat konfigurasi. Compose hanya menerima lokasi file saat membuat ulang backend akun dari entry point operator. Jangan arahkan diagnostik Compose atau fixture pengujian ke keempat file produksi.
3. Jalankan `make verify PRODUCT=<produk>` dan `make smtp-verify PRODUCT=<produk>` dari root. Pemeriksaan SMTP berjalan di container `order-frontend`, `booking-frontend`, atau `cash-frontend` dan menguji koneksi serta autentikasi yang digunakan worker. Pastikan container tersebut dapat membuat koneksi keluar ke Gmail TCP 587. Tiga produk Next.js menggunakan network `front` yang sudah tersedia.
4. Uji delivery secara eksplisit dari lingkungan yang diizinkan dengan `SMTP_TEST_TO=<alamat-inbox-uji> make smtp-verify PRODUCT=<produk>`. Jika server menerima pesan, konfirmasikan secara terpisah bahwa pesan muncul di inbox uji. Uji pembuatan pelanggan, pengaturan kata sandi, dan reset pada tenant uji melalui login produk. Verifikasi tertulis harus mencatat produk, revisi, status outbox, dan hasil inbox tanpa menyalin token atau alamat pelanggan ke log.

Untuk pembatasan berdasarkan IP pelanggan, gunakan ingress tepercaya yang menimpa `X-Real-IP` dan blokir akses langsung ke backend. Pada `.env` produk gunakan `TRUST_PROXY_IP=yes` untuk Order, Booking, dan Cash bila kedua kondisi tersebut terpenuhi. Tanpa IP tepercaya, permintaan pemulihan berbagi batas per-IP sebagai perlindungan konservatif.

Saat mengganti App Password, jalankan `make smtp-config`, lalu jalankan `env -u DEPLOYED_REVISION make update PRODUCT=<produk>` dan `make smtp-verify PRODUCT=<produk>` untuk setiap produk. Perintah update memuat ulang konfigurasi runtime pada revisi yang sama. `make smtp-config` mempertahankan kunci enkripsi yang ada. Jika ada file kunci hilang, pulihkan dari cadangan sebelum rollout. Penggantian kunci tidak bisa membuka payload yang masih dienkripsi dengan kunci lama. Pertahankan App Password terpisah dari setiap kunci outbox dan batasi akses Docker pada operator yang berwenang mengelola rahasia runtime.

Rollback mengikuti guard checksum dan histori masing-masing produk. Karena rilis ini menambah migrasi dan akun baru dapat masih menunggu pengaturan kata sandi, gunakan perbaikan maju jika histori berbeda atau image lama tidak mampu melayani state yang sudah ditulis. Pertahankan kunci, database, token dan outbox. Jika pemulihan snapshot diperlukan, jalankan pada stack terisolasi, verifikasi sesi, langganan, dan data sejak snapshot, lalu koordinasikan cutover. Jangan rollback dengan menghapus tabel, mengosongkan volume, atau menerbitkan kata sandi sementara untuk akun yang sedang menunggu setup.

[Nodemailer SMTP](https://nodemailer.com/smtp/) · [Docker Compose env_file](https://docs.docker.com/reference/compose-file/services/#env_file) · [Google App Passwords](https://support.google.com/accounts/answer/185833)

## Konfigurasi Compose per produk

`make config PRODUCT=<produk>` memvalidasi konfigurasi kanonis tanpa mencetak ENV yang sudah di-resolve. Pakai perintah produk di bawah untuk fixture lokal. `make status PRODUCT=<produk>` melihat service pada project terpilih.

| Produk | Compose dan konfigurasi | Identitas dan ingress | Data persisten |
| --- | --- | --- | --- |
| Landing | `apps/landing/docker-compose.yml`. Build statis tanpa kredensial runtime. | Project `landing`. `www.mumix.biz.id` menuju `landing-frontend:8080` pada network `proxy`. Gunakan DNS `landing-frontend`; alias lama dihapus. Ikuti [transisi container lama](../apps/landing/README.md#transisi-dari-container-lama) saat upgrade identitas. | Tanpa volume. |
| Cash | `apps/cash/docker-compose.yml`, `docker-compose.runtime.yml`, dan `docker-compose.prod.yml` (ingress produksi). | Project `cash`, domain `cash.mumix.biz.id`. Ingress `cash-frontend:3000` di network `proxy`; drill/restore memakai runtime terisolasi. | `cash_postgres_data`, `cash_minio_data` (volume `cash_signatures` lama dipertahankan sampai cutover diverifikasi) dan state `apps/cash/.state/cash`. |

Ingress produk memakai `proxy`; tiga service penerima upload memakai network internal eksternal `shared_scanner`. Database, sesi, dan object storage tetap per produk. Shared scanner dikelola terpisah: `make scanner-config`, edit `infra/scanner/.env`, lalu `make scanner-resources` dan `make scanner-verify` ([panduan](scanner/README.md)). Simpan `.env` tiap produk di tempat yang disetujui. Gunakan hak akses privat. **Pertahankan credential, volume, project dan state operator saat cutover.**

| Produk | Health yang dipakai | Batas dan log yang berlaku |
| --- | --- | --- |
| Landing | `/healthz` | 0,5 CPU, 128 MiB, 64 PID, log `json-file` rotasi `10m` × `3`. |
| Cash | `/api/health/live` dan `/api/health/ready` | CPU/RAM dari state per service dan logging `local` rotasi `10m` × `3` pada seluruh service overlay production termasuk provisioning. |

Untuk Cash ikuti [runbook operator](../apps/cash/README.md) dan gunakan state sintetis privat. Landing memvalidasi langsung dengan `docker compose config --quiet`. [Prosedur deployment dan rollback](#operasi-produk-dari-root-monorepo)

## Standar build container MUMIX

| Penggunaan | Image dan digest |
| --- | --- |
| MinIO Order, Booking dan Cash | `docker.io/chainguard/minio:latest@sha256:3614fc2e165a6ac257b6481a0ce244522e3caeff331dae97ce80620cf1720486` |
| Node 24.24.0 untuk build, operator dan runtime enam produk | `node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8` |
| Build Landing | `node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f` |
| Runtime Landing | `nginx:stable-alpine@sha256:f0727776f9401cbf050049551a438f4a5343b007220b14c9432af54a0bb9a849` |

Operator Wolfi menyalin Node dari image Bookworm terpin dan memeriksa versinya sebelum instalasi. BuildKit memasang npm dari digest yang sama secara baca-saja khusus saat instalasi. Image operator akhir harus bebas dari npm. Paket OpenSSL 3 dan libstdc++ tetap berasal dari Wolfi. Docker dapat memakai layer yang sama untuk digest Node Bookworm pada platform yang sama. Setiap Dockerfile menyimpan pin agar produk tetap dapat dibangun dari context masing-masing. Cache package tetap terpisah per produk. Instalasi memakai `npm ci` pada setiap produk. Simpan lockfile per produk atau per service sesuai baseline.

Landing memakai Node Alpine (musl) saat build dan Nginx saat runtime. Cash memakai runtime Chainguard `glibc-dynamic` dengan user `65532:65532`. PostgreSQL, MinIO dan ClamAV mengikuti baseline produk. Layer base dan cache build menyimpan artefak build. State runtime berada di service dan volume masing-masing.

Untuk perubahan pin berikutnya, catat manifest platform yang digunakan, lalu uji native modules, engine Prisma, build, startup dan hardening pada produk yang memakai image tersebut. Pertahankan context build mandiri dan image rilis terdahulu untuk rollback.

### Order dan Booking
Gunakan [Order](../apps/order/README.md) dan [Booking](../apps/booking/README.md) untuk konfigurasi, migrasi, ingress, resource, rollback, release gate dan batas rilis. Makefile root mendukung keduanya, termasuk bootstrap/reset admin, resources, logs dan images.

## Kontrak nama instalasi bersih

Project: `shared`, `landing`, `order`, `booking`, `cash`, `kos`, `laundry`, `absen`. Container, service dan image menggunakan kebab-case; network dan volume menggunakan snake_case. Produksi memakai satu `shared-scanner`, dua network (`shared_scanner`, `shared_scanner_updates`), volume `shared_scanner_signatures`. Order memakai `order_postgres_data` dan `order_minio_data`, Booking memakai `booking_postgres_data` dan `booking_minio_data`. Tidak ada Published Ports untuk seluruh service produksi, termasuk frontend, PostgreSQL, MinIO dan ClamAV. NPM memakai hostname container dan port internal pada network `proxy`. Guard memeriksa model Compose produksi yang telah di-resolve sebelum rollout; port loopback hanya untuk development, CI dan drill/restore terisolasi. Nama volume baru tidak memindahkan data; hentikan operasi jika ditemukan state lama, gunakan backup dan cutover yang telah diverifikasi, jangan prune global. Shared development memakai project `shared-dev`, terpisah dari produksi.

### Perubahan email pelanggan

Admin platform dapat mengganti email akun pelanggan aktif tanpa mengganti UUID atau langganan. Verifikasi alamat baru bersama pelanggan sebelum konfirmasi. Perubahan mencabut sesi dan token sebelumnya secara transaksional, menonaktifkan kata sandi lama, serta menjadwalkan tautan pengaturan ke email baru dan notifikasi tanpa token ke email lama melalui antrean independen terenkripsi. Antrean notifikasi memiliki lease, maksimal empat percobaan dan kedaluwarsa 24 jam. Akun yang ditangguhkan harus dipulihkan secara terpisah; perubahan email tidak memulihkan akses secara otomatis. Migrasi username lama Order/Booking tetap tersedia.

### Diagnosis dan monitoring operasional

Tidak ada target Makefile tambahan. Utilitas berikut dijalankan langsung dari root repository bila diperlukan; alur Makefile existing tetap sama.

`python3 -B infra/deploy/doctor.py all` dari root repository, atau pilih satu produk. Tambahkan `--public` untuk probe HTTPS tanpa redirect. JSON mencatat identitas service, health, OOM flag, restart count, published port bindings, image ID, kapasitas filesystem checkout, MemAvailable host, dan usia marker backup seluruh produk dinamis. Scanner diperiksa sekali bila produk dinamis dipilih. Exit 1 jika ada FAIL; WARN perlu ditinjau (restart historis, healthcheck tidak tersedia atau marker backup hilang/kedaluwarsa 24 jam). Tidak menjalankan Compose up, exec, migrasi, restart, backup, cleanup, SMTP atau pembacaan secret/log. Probe bukan pengganti `make verify`, pemeriksaan filesystem Docker terpisah atau restore drill.

`python3 -B infra/deploy/doctor.py all --public --strict` menambahkan probe HTTPS dan mode strict (exit 1 untuk WARN/FAIL). Gunakan scheduler eksternal yang telah diotorisasi, misalnya n8n melalui SSH terbatas; jangan memberikan Docker socket atau secret produk ke n8n. Notifikasi berdasarkan perubahan status atau interval reminder yang dipilih operator. Belum ada scheduler, pengiriman alert, atau self-healing otomatis.

### Audit rilis dan backup

`python3 -B infra/deploy/platform-audit.py release-status all` membaca record rilis Order, Booking dan Cash; Landing melaporkan WARN karena memakai guard native. `python3 -B infra/deploy/platform-audit.py backup-status all` menampilkan bukti backup existing. `python3 -B infra/deploy/platform-audit.py backup-verify all` memeriksa SHA-256 arsip migrasi PostgreSQL dan arsip lokal default DB+objek Cash/Order/Booking, termasuk manifest, checksum payload dan setiap objek, tanpa ekstraksi ke filesystem. Arsip lokal Order/Booking yang dirujuk marker wajib tersedia. Arsip Cash offsite/custom tetap WARN bila audit tidak dapat membuktikannya. Pemeriksaan byte bukan bukti restore atau rekonsiliasi referensi bisnis. Jalankan checksum besar pada jam sepi.

`(cd apps/cash && python3 -B infra/ops.py backup)` menggunakan operator Cash existing; pastikan konfigurasi project produksi cash, tanpa override CASH_PROJECT/CASH_STATE_ROOT. `(cd apps/order && python3 -B infra/ops.py backup)` atau `(cd apps/booking && python3 -B infra/ops.py backup)` memakai lock dan verify native; frontend berhenti sementara untuk capture DB dan objek, pg_restore membaca dump penuh, lalu container asli dinyalakan kembali sebelum pengemasan akhir. Marker diperbarui hanya sesudah readiness native lulus. Jika gagal, marker lama dipertahankan; arsip yang diterbitkan tetapi belum tercatat perlu ditinjau operator. Arsip lokal privat berada di `.state/<product>/backups` (Cash mendukung konfigurasi lokasi/offsite existing). Jalankan dalam maintenance window. Backup secret/role, retensi dan penjadwalan lintas produk belum lengkap. Jangan menjadwalkan backup/restore otomatis sebelum uji disposable; jika terinterupsi, periksa status dan pulihkan frontend melalui operator native, jangan hapus state.

### Export backup terenkripsi

`python3 -B infra/deploy/backup-export.py order --archive /absolute/archive.tar --destination /absolute/private/mount --recipient FULL_GPG_FINGERPRINT` mendukung Kas/Resto/Reservasi/Kos/Laundry/Absen. Tujuan harus sudah tersedia, privat, milik operator dan pada filesystem berbeda. Arsip diverifikasi, dienkripsi ke fingerprint eksplisit dengan GPG existing, dipublikasikan tanpa overwrite dan checksum ciphertext diperiksa ulang. Tidak memasang paket atau mount, menghapus sumber, atau mengirim ke endpoint default. Filesystem berbeda bukan bukti lokasi geografis offsite; operator menyediakan mount offsite/transport terotorisasi dan menguji dekripsi/restore. Cash tetap mendukung SFTP existing. Tidak ada retensi/purge otomatis.

### Restore drill PostgreSQL (Order/Booking)

Pada host disposable nonproduksi, salin arsip privat, siapkan engine PostgreSQL yang cocok dan sudah ada lokal, lalu jalankan `DRILL_CONFIRM=1 python3 -B infra/deploy/restore-drill.py order --archive /absolute/archive.tar --image sha256:IMAGE_ID` (atau `booking`, `kos`, `laundry`, `absen`, `cash`). Image ditentukan dengan immutable ID. Container sementara berjalan sebagai user OS `postgres`, menggunakan network none, tanpa volume/mount produksi, tanpa port/secret, batas 768 MiB/0.5 CPU, auto-remove dan cleanup berdasarkan label unik. Drill membandingkan histori migrasi setelah pg_restore dan memeriksa checksum objek, bukan restore MinIO, rekonsiliasi bisnis atau pengujian aplikasi. Belum ada bukti runtime pada engine aktual; jangan menganggap sebagai RTO penuh. Cash tetap memiliki restore native terisolasi.

### Cleanup tag rilis

`python3 -B infra/deploy/cleanup.py all` adalah dry-run. Order/Booking memerlukan record aktif/previous valid, operator lock, tidak ada pending rollout, dan identitas frontend cocok. Image semua container (termasuk stopped dan lintas project) serta image aktif/previous dilindungi. `python3 -B infra/deploy/cleanup.py order --apply` (atau Booking) hanya menghapus tag frontend lama yang lolos pemeriksaan ulang, tanpa force/prune parent. Jalankan pada jam sepi setelah review dry-run. Tidak menghapus engine/operator image, backup, volume, build cache atau resource proyek lain. Landing/Cash belum didukung; WARN bukan izin cleanup. Inspeksi kegagalan parsial sebelum retry.

### Standar keamanan database (acuan Cash)

Untuk setiap database multi-tenant: role migrator terpisah dari runtime control, tenant dan public sesuai kebutuhan; tidak ada runtime SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION atau membership migrator; grant eksplisit; tenant context transaction-local dari identitas terotorisasi; RLS ENABLE/FORCE dengan USING/WITH CHECK pada tabel tenant; default deny tanpa scope; resolver publik sempit; audit append-only; composite FK lintas tenant bila relevan. Uji pada role runtime aktual: no context, cross-tenant read/write, reuse koneksi, control tidak dapat mengakses tabel transaksi, public projection, login/recovery, dan migrasi dari versi sebelumnya. Jangan menyalin skema Cash atau menggabungkan database produk.

Kas menjadi acuan. Resto, Kos, Laundry dan Absen memisahkan control dan tenant. Reservasi memakai migrator serta tiga role runtime sejak [cutover 0018](deploy/MIGRATION-BACKUPS.md#cutover-reservasi-0018). Landing tidak memiliki database. Periksa deployment dari runtime.

`python3 -B infra/deploy/database-security.py all` (atau satu produk) memeriksa katalog PostgreSQL aktual dari container produksi yang identitasnya diverifikasi, dengan transaksi READ ONLY. Melaporkan role berprivilege tinggi, role membership, schema CREATE, owner, ENABLE/FORCE RLS, jumlah policy serta direct grants pada tabel bisnis yang terdaftar. Tidak membaca row pelanggan, secret, URL atau isi policy, tidak mengubah database. Exit 1 jika kontrak belum terpenuhi. Pemeriksaan Reservasi mencakup pemisahan role dan penonaktifan login lama. Ini baseline diagnostik, bukan bukti isolasi runtime dan bukan gate otomatis rollout. Jalankan uji perilaku tenant dan seluruh gate sebelum menyatakan setara Cash.


Verifikasi domain publik melalui jalur existing `make verify PRODUCT=<produk> VERIFY_PUBLIC=1` menggunakan satu implementasi `infra/deploy/public_health.py`. Seluruh produk memeriksa health dan homepage melalui HTTPS tanpa redirect; Order/Cash memerlukan JSON `status: ok`, Booking memerlukan boolean `ok: true`, Landing mempertahankan kontrak HTTP 200 existing. Doctor memakai probe readiness yang sama. Tidak ada perubahan endpoint atau target Makefile.

Penyimpanan record rilis dan marker backup Cash/Order/Booking memakai publikasi atomik yang sama (`operator_state.py`), file privat 0600, fsync file dan direktori, menolak symlink/target tidak privat. Format record dan lock per produk tetap independen. Arsip lokal dan restore Cash menggunakan verifier checksum DB/objek yang sama dengan Order/Booking dan memvalidasi bucket serta manifest Cash; arsip Cash legacy tetap diterima. Pengiriman offsite Cash memvalidasi staged object inventory sebelum enkripsi; dump PostgreSQL dibaca penuh, bukan sekadar TOC. Ini tidak menggantikan restore drill aktual.

Shared Platform Core: token acak 256-bit, SHA-256 digest, pembanding secret berformat hex, dan jalur verifikasi kata sandi akun tidak dikenal berasal dari `packages/shared-platform/security.mjs` dan dipakai enam produk database melalui salinan build-context terverifikasi CI. Encoding token, cookie, database, sesi, serta parameter Argon2 existing tidak diubah; penyamaan parameter hashing memerlukan uji beban dan persetujuan kapasitas, bukan perubahan resource diam-diam. Landing tidak mempunyai auth. Shared auth lifecycle dan otorisasi database tetap memerlukan pengujian runtime tersendiri.

### Produk baru

Operator baru menggunakan implementasi bersama `operational_product.py`. SMTP dan kunci existing tidak diganti. Kapasitas bootstrap otomatis seluruh portofolio memerlukan sekitar 11 GiB RAM dan 6 vCPU. Verifikasi Full CI, restore drill dan HTTPS sebelum mempublikasikan tautan produk baru.

### Backup Kos, Laundry dan Absen

Gunakan `(cd apps/kos && python3 -B infra/ops.py backup)` (atau direktori laundry/absen). Jalankan dalam maintenance window. Operator memeriksa rilis aktif, menghentikan frontend sementara, membuat dump PostgreSQL, membaca dump dengan pg_restore, menyalakan kembali container yang sama, memeriksa readiness, dan mencatat marker setelah backup diverifikasi. Format arsip bersama menggunakan inventory objek kosong dengan bucket null; ketiga produk tidak menyimpan berkas pengguna di MinIO. Gunakan arsip lokal privat di .state/<product>/backups untuk audit checksum, ekspor terenkripsi, dan restore drill PostgreSQL terisolasi seperti di atas. Backup sebelum migrasi tetap merupakan mekanisme terpisah. Jangan menganggap drill DB sebagai pemulihan secret, ingress, atau aplikasi lengkap. Seluruh prosedur masih memerlukan pembuktian runtime.
