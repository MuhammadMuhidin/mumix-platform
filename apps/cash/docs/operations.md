# Runbook VPS Mumix Cash

## Persiapan dan batas akses

Gunakan Linux dengan Docker Engine, BuildKit, Compose v2.24.4 atau lebih baru, Python 3.11+, Make, Git, OpenSSH, GnuPG dan Caddy 2.10+. Build dan regresi memakai Node 24 dan npm. Runner dan VPS harus memakai arsitektur image yang sama. Operator Docker dapat membaca credential container dan data tenant. Batasi akses SSH dan Docker ke operator yang ditunjuk, catat perubahan dan pisahkan akun SFTP backup dari pengelola aplikasi. Siapkan filesystem terenkripsi untuk Docker dan staging. Ukur ruang untuk bucket lengkap, dump, ciphertext, salinan verifikasi, restore kedua dan dua rilis image.

1. Pilih SHA yang selesai direview. Checkout SHA tersebut di direktori produksi permanen. Dari root monorepo, jalankan `make config PRODUCT=cash` sebagai operator pemilik checkout. State privat dibuat otomatis di `apps/cash/.state/cash` (0700), tanpa sudo. Pada instalasi kosong file dibuat otomatis; isi anggaran sebelum mengulang config. File `apps/cash/.env` berizin 0600, tidak masuk Git atau build context. Generator menolak menimpa file yang sudah ada. Drill/restore tetap memakai `stack.env` privat di direktori state masing-masing. Jangan gunakan checkout produksi untuk pengembangan lokal.
2. Isi `FRONTEND_CPUS/FRONTEND_MEMORY`, `POSTGRES_CPUS/POSTGRES_MEMORY`, `MINIO_CPUS/MINIO_MEMORY` dan `SCANNER_CPUS/SCANNER_MEMORY` sesuai kapasitas yang tersedia setelah OS, proxy dan layanan lain. CPU berupa angka positif, memori memakai satuan m atau g. Nama APP/DB/STORAGE lama tetap diterima, jangan gabungkan nama lama dan baru untuk limit yang sama. Gunakan `make resources PRODUCT=cash` untuk perubahan limit pada container aktif. Ukur peak RSS ClamAV saat reload signature dan saat restore. Sisakan headroom untuk job migrasi, backup, kernel dan page cache. Verifikasi limit efektif dengan `docker stats --no-stream` dan `docker inspect` pada tiap container. Uji beban dan persetujuan kapasitas masih diperlukan.
3. Default `BACKUP_MODE=local`: tidak perlu GPG, SFTP atau `STAGING_DIR`. Backup disimpan pada `.state/cash/backups/` (0700, arsip 0600); gunakan filesystem terenkripsi dan ruang yang cukup untuk dump, objek, arsip dan salinan verifikasi. `BACKUP_LOCAL_DIR` opsional: direktori absolut privat milik operator, parent sudah ada. Untuk mode off-site, pilih `BACKUP_MODE=offsite` dan isi tujuan SFTP `BACKUP_REMOTE=user@host:/direktori`, fingerprint publik GPG penerima di `BACKUP_RECIPIENT` dan direktori privat absolut di `STAGING_DIR`. Buat direktori SFTP terlebih dahulu. `BACKUP_SSH_CONFIG` opsional menunjuk file konfigurasi OpenSSH operator. Pin host key dari kanal tepercaya dan pakai key khusus atau agent. Pastikan direktori remote hanya dapat diakses tim pemulihan. Siapkan salinan immutable atau kontrol hapus independen pada host tujuan. Simpan private key GPG pada operator recovery terpisah, escrow konfigurasi aplikasi terutama `RATE_KEY`. Uji akses dengan identitas operator yang akan menjalankan backup.
4. Pertahankan `APP_ORIGIN=https://cash.mumix.biz.id`. Frontend mengikat loopback port 3130. Jika port berubah, sesuaikan upstream Caddy. PostgreSQL dan MinIO hanya masuk jaringan internal per project. Volume database, objek dan signature mendapat prefiks project. Lingkungan dev memakai project `cash-dev`. Produksi memakai `cash`, latihan `cash-drill-*`, pemulihan `cash-restore-*`. Pisahkan seluruh secret dan budget dari Wedding/Edu.
5. Siapkan A/AAAA ke ingress yang disetujui. Validasi IPv6 bila menerbitkan AAAA. Izinkan 80/443 ke proxy untuk redirect HTTP dan ACME. Gabungkan [vhost Caddy](../infra/Caddyfile) ke konfigurasi host di bawah pengawasan pengelola ingress. Validasi keseluruhan konfigurasi dengan `caddy validate --config /etc/caddy/Caddyfile`, reload setelah approval DNS/TLS. Periksa SAN sertifikat, masa berlaku, redirect dan header HSTS. Caddy menimpa X-Real-IP dengan alamat peer. Bila ada CDN, tetapkan daftar proxy tepercaya sebelum memilih alamat klien. Batasi user lokal VPS yang bisa mencapai loopback atau Docker.

## Nginx Proxy Manager (opsional)

Produksi Cash memakai network eksternal `proxy` secara tetap, seperti Landing dan Wedding. Pastikan NPM terhubung ke network tersebut. `docker-compose.prod.yml` mendefinisikan ingress frontend; wrapper menggabungkan base, runtime, dan produksi. Drill dan restore menggunakan base dan runtime saja, sedangkan dev memakai konfigurasi dev. `.env` baru tidak memerlukan PROXY_NETWORK. Nilai lama kosong atau proxy masih diterima tanpa menimpa file; network khusus lama harus dipindahkan ke proxy secara eksplisit. Di NPM gunakan scheme http, host cash-frontend, port internal 3000, TLS dan Force SSL. Database, MinIO dan scanner tidak bergabung dengan ingress. Port loopback dipertahankan untuk operasi lokal dan pemulihan; project restore tetap menggunakan jalur loopback.

## Peralihan nama project (instalasi kosong)

Perubahan ini bukan migrasi data. Project lama `mumix-cash-prod` dan volume lamanya tidak digunakan ulang. Pastikan backup terverifikasi bila ada data yang perlu dipertahankan, lalu hentikan dan hapus hanya container project lama dari checkout dan konfigurasi lamanya. Jangan menjalankan prune global atau menghapus volume Wedding/Edu. Volume lama boleh dipertahankan untuk investigasi. Jika project `cash` pernah dipakai untuk dev, pastikan resource tersebut diarsipkan atau dibersihkan secara terpisah sebelum instalasi baru. Konfigurasi produksi adalah `apps/cash/.env`; state rilis berada di `apps/cash/.state/cash/`. Jalankan generator sekali, isi budget dan konfigurasi operator. Jangan menyalin `release.json` dari project berbeda. Untuk state project cash yang sama, gunakan prosedur pemindahan berikut. Preflight menolak container project lama dan resource `cash` yang sudah ada sebelum inisialisasi pertama. Marker `deployment-started` menandai percobaan awal agar retry tidak dianggap sebagai instalasi baru. Jangan menghapus state saat deployment berjalan.

## Pemindahan konfigurasi lama

Dari root monorepo, hentikan operasi deployment/backup lain terlebih dahulu. Jika `.env` belum ada dan konfigurasi lama masih tersedia, salin tanpa merotasi secret:

```bash
test -r /var/lib/mumix-cash/cash/stack.env &&
(umask 077; set -o noclobber; cat /var/lib/mumix-cash/cash/stack.env > apps/cash/.env) &&
sed -i '/^PROXY_NETWORK=/d' apps/cash/.env &&
chmod 600 apps/cash/.env &&
make config PRODUCT=cash
```

Jangan menimpa `.env` yang sudah ada. Simpan file lama sebagai salinan privat untuk rollback checkout lama. Jangan menghapus state rilis atau volume. Bila berganti checkout, pindahkan `.env` asli secara aman; generator menolak inisialisasi baru bila state lama ditemukan.

## Pemindahan state operator lama (project yang sama)

Untuk instalasi kosong tanpa state lama, tidak ada tindakan tambahan. Jika versi sebelumnya sudah mencatat deployment, hentikan seluruh operasi deploy/update/backup/restore dan timer pada semua checkout. Simpan salinan privat state asli dan pindahkan direktori project yang sama secara utuh, bukan membuat state baru. Dari root monorepo, dengan kepemilikan direktori di tangan operator:

```bash
test -d /var/lib/mumix-cash/cash &&
test ! -e apps/cash/.state/cash &&
test ! -L apps/cash/.state/cash &&
install -d -m 700 apps/cash/.state &&
mv --no-clobber -T /var/lib/mumix-cash/cash apps/cash/.state/cash &&
chmod 700 apps/cash/.state apps/cash/.state/cash
```

Jika stack.env lama ikut dipindahkan, gunakan isinya untuk memulihkan apps/cash/.env apabila belum ada; jangan rotasi secret. Periksa `make config PRODUCT=cash`, kemudian `make status PRODUCT=cash` untuk instalasi existing. Default baru menolak state lama yang masih berisi data operasional; direktori lama kosong atau hanya memiliki lock idle tidak menghalangi fresh deployment. `CASH_STATE_ROOT` tetap tersedia untuk recovery atau penggunaan lokasi state khusus secara eksplisit, dengan struktur <root>/<project>. Jangan jalankan checkout lama dan baru dengan state/lock berbeda secara bersamaan.

## Rilis dan update

Workflow PR menguji aplikasi dan operasi memakai fixture sintetis. Dispatch manual di main yang lulus seluruh gate menghasilkan paket image dan checksum. Operator mengambil artefak dari run untuk SHA yang disetujui, membandingkan SHA Git dan digest artefak GitHub, lalu menjalankan `sha256sum -c release.sha256` dan `zstd -dc release.tar.zst | docker load` dengan `set -o pipefail`. Pada host build, `make build` menghasilkan pasangan `mumix-cash-runtime:<SHA>` dan `mumix-cash-operator:<SHA>`. Simpan paket rilis sebelumnya dan backup key di lokasi terpisah.

Jalankan `make deploy` pada instalasi kosong dan `make update` dari checkout SHA tujuan saat memperbarui. Keduanya membangun image yang belum tersedia (atau gunakan `CASH_BUILD=0` untuk mewajibkan artefak terverifikasi), memakai lock nonblocking per project, memverifikasi label image, checksum SQL, urutan histori Prisma dan hasil readiness. Wrapper hanya memperbarui penunjuk rilis sesudah frontend sehat. Pada deploy project produksi cash, setelah readiness berhasil, operator diminta email dan password 15–256 karakter hanya jika belum ada admin. Jika bootstrap gagal atau dibatalkan, rilis sehat tetap tercatat; ulangi deploy atau jalankan make admin PRODUCT=cash. Update, restart, rollback, drill dan restore tidak menjalankan bootstrap otomatis. Dev memakai `npm ci && make dev`. Untuk regresi, pasang Chromium Playwright dan jalankan `make test` pada stack dev sintetis. `make security` memasang Trivy 0.76.2 terverifikasi untuk Linux x86-64, mengaudit kedua lockfile, menjalankan aturan ESLint untuk sink berbahaya dan Gitleaks, lalu memindai lima image. Exit nonzero memblokir paket.

Project produksi memakai checkout permanen; `.state/` dan `.env` asli harus dipertahankan. Jangan gunakan git clean -x. Jika mengganti checkout, hentikan operasi dan pindahkan keduanya secara aman sebelum melanjutkan. Untuk alat Compose langsung dan bootstrap admin, gunakan konteks berikut dari direktori `apps/cash`. Sesuaikan project hanya untuk drill. Pastikan shell tidak mengekspor nilai credential dengan nama yang sama dengan file operator.

```bash
project=cash
config=.env
if [[ "$project" != cash ]]; then
  config=${CASH_STATE_ROOT:-.state}/$project/stack.env
fi
rev=$(git rev-parse HEAD)
export APP_IMAGE=mumix-cash-runtime:$rev OPERATOR_IMAGE=mumix-cash-operator:$rev
overlay=()
if [[ "$project" == cash ]]; then
  overlay=(-f docker-compose.prod.yml)
fi
dc() { COMPOSE_PROJECT_NAME="$project" docker compose -p "$project" --env-file "$config" -f docker-compose.yml -f docker-compose.runtime.yml "${overlay[@]}" "$@"; }
read -rs -p 'Password awal admin: ' password
printf '%s' "$password" | dc run --rm -T --no-deps migrate node_modules/.bin/tsx scripts/admin.ts bootstrap "$ADMIN_EMAIL"
unset password
```

Bootstrap otomatis saat deploy produksi apabila belum ada admin. `make admin PRODUCT=cash` tetap tersedia untuk menyelesaikan bootstrap manual dan melewati akun existing. Untuk otomasi noninteraktif, sediakan ADMIN_EMAIL dan ADMIN_PASSWORD melalui environment privat, bukan argumen command line atau .env produksi. Untuk reset gunakan subcommand `reset` dan lindungi token sekali pakai yang ditulis ke stdout. Jangan merekam sesi perintah tersebut. Simpan `.env` produksi di secret store operator. Untuk rotasi, jadwalkan maintenance, ambil backup dan koordinasikan perubahan password role PostgreSQL dengan file konfigurasi. Init DB hanya membuat role pada volume kosong. Rotasi root MinIO dan user aplikasi melalui prosedur MinIO, cabut identitas lama, lakukan update dan uji akses. Rotasi `RATE_KEY` memengaruhi rate limit. Kode unggah historis tidak lagi dapat digunakan.

## Migrasi, kegagalan dan rollback

Semua migrasi yang disetujui memiliki checksum tertinjau di `infra/migrations.sha256`. PR migration baru harus menyertakan pengujian upgrade pada salinan, dampak lock/waktu, kompatibilitas reader dan writer, serta rencana perbaikan maju. Hanya migrasi nondestruktif yang sudah ditinjau boleh masuk daftar otomatis. Perubahan penghapusan atau penulisan ulang data memerlukan prosedur maintenance manual terpisah. Jangan mengubah SQL yang sudah diterapkan. Migrasi pembatalan tagihan menambah kolom nullable, constraint, trigger dan kalkulasi laporan. Ukur waktu validasi constraint pada salinan data sebelum maintenance.

Untuk rilis yang sudah memiliki catatan sehat, preflight memeriksa volume database dan objek sebelum Compose dapat membuatnya. Penggantian image DB/storage atau perubahan schema memerlukan backup dari service lama. Bila container lama dibutuhkan, jalankan dari checkout terakhir dengan volume aslinya dan ulangi update.

Konfigurasi lama tanpa `BACKUP_MODE` memakai lokal jika parameter off-site kosong; bila salah satu parameter off-site sudah diisi, tetap gunakan mode off-site (tidak ada fallback diam-diam).

Saat histori bukan prefix yang dikenal atau ada migrasi gagal, hentikan rollout. Untuk upgrade berisi data, alat menghentikan frontend, membuat backup lokal terverifikasi atau backup terenkripsi melalui SFTP sesuai mode, menerapkan Prisma dengan role migrator dan memeriksa histori. Hentikan juga job penulis eksternal atau sesi DBA sebelum backup. Saat upgrade gagal, jaga maintenance, periksa histori, log dan snapshot. Jalankan ulang hanya setelah penyebab teratasi. Gunakan `prisma migrate resolve` hanya sesudah DBA membuktikan status transaksi dan menyetujui perbaikan. Dilarang reset, down dengan penghapusan volume, atau prune global.

`make rollback` menjalankan image sehat terdahulu sesudah membandingkan ID image dan seluruh histori schema. Pada percobaan deploy gagal dengan image baru, alat memilih rilis sehat terakhir. Perubahan schema memblokir rollback biner ke versi dengan histori berbeda, termasuk migrasi aditif. Periksa juga perubahan makna data, konfigurasi dan kompatibilitas API sebelum memberi instruksi rollback. Jika terhalang, terbitkan perbaikan maju atau lakukan restore terisolasi dan rekonsiliasi seluruh posting sesudah snapshot sebelum keputusan cutover.

Migrasi `202611290002_invoice_membership` mengganti keunikan tagihan dengan indeks yang berlaku untuk baris non-void. Migrasi membatalkan tagihan lama yang belum lunas dan jatuh tempo di luar masa keanggotaan, mencabut kode unggahnya, serta mencatat kejadian `INVOICE_MEMBERSHIP_CORRECTION` per tagihan. Verifikasi kejadian ini di Aktivitas setelah upgrade. Jalankan migrasi tanpa writer lama karena perintah pembuatan tagihan versi lama masih bergantung pada constraint sebelumnya. Gunakan prosedur perbaikan maju atau restore terisolasi jika upgrade perlu dipulihkan.

## Backup dan pemulihan

`make backup` mengambil lock yang sama dengan deploy. Aplikasi berhenti sementara untuk mendapatkan snapshot DB dan bucket yang konsisten. Alat membuat dump PostgreSQL custom dengan owner/ACL, mengambil seluruh objek melalui API privat, memeriksa digest objek yang direferensikan receipt/proof dan konsistensi payment. Manifest mencakup histori migrasi dan fingerprint saldo per tenant. Mode lokal mengarsipkan komponen ke TAR privat, memeriksa ulang manifest dan digest setiap komponen, lalu mempublikasikan arsip atomik dengan SHA-256 pada nama file. Arsip lokal tidak dienkripsi oleh aplikasi; gunakan filesystem terenkripsi. Mode off-site mengenkripsi menggunakan public key GPG sebelum transfer SFTP; file remote sementara dipublikasikan setelah unduhan balik cocok byte demi byte. Mode lokal tidak melindungi dari kehilangan VPS; backup off-site tetap direkomendasikan. Tidak ada penghapusan otomatis; operator wajib memantau ruang dan mengelola retensi. Status sukses menyimpan nama arsip di `last-backup.json`. Jika upload gagal, cek ruang, host key, izin SFTP, fingerprint dan log. Verifikasi aplikasi kembali siap. Pada kegagalan backup pra-migrasi, frontend lama yang sebelumnya berjalan dicoba dinyalakan kembali; update tetap gagal dan migrasi tidak dijalankan. Periksa status dan kesiapan layanan.

Jadwalkan `make backup` lewat timer host setelah RPO disetujui. Rekam waktu mulai, downtime, byte, waktu upload dan usia backup terakhir. Retensi, versioning/immutability dan penghapusan diatur pada storage tujuan setelah persetujuan. Backup tidak mengarsipkan password role, private key GPG, sertifikat TLS atau secret host. Simpan dan uji pemulihannya melalui escrow terpisah.

1. Ambil nama arsip sukses (memuat SHA-256 TAR lokal atau ciphertext GPG) dari catatan backup tepercaya. Untuk TAR lokal, default sumber adalah `.state/cash/backups/`; jika sumber berbeda, isi `BACKUP_LOCAL_DIR` di konfigurasi project restore. Untuk GPG, gunakan konfigurasi SFTP/staging dan private key recovery. Pilih SHA yang cocok dengan histori. Siapkan host recovery terenkripsi, project baru bernama `cash-restore-<id>`, port loopback tersendiri dan state privat baru melalui generator. Pakai nama bucket yang sama, isi budget, SFTP, staging dan origin lokal. Sediakan private key recovery hanya pada host pemulihan tepercaya. Pisahkan latihan sintetis dari data asli.
2. Jalankan `CASH_PROJECT=cash-restore-<id> ARCHIVE=<nama.gpg> make restore`. Alat menolak project yang sudah memiliki container atau volume. Restore hanya menjalankan PostgreSQL dan MinIO, merekonstruksi role/policy, memulihkan database dalam satu transaksi dan membaca ulang isi bucket dari S3. Verifikasi histori, checksum tiap objek, referensi file, fingerprint ledger, alokasi/invoice/payment/reversal. Kegagalan meninggalkan target terisolasi untuk investigasi. Ulangi pada nama project baru.
3. Untuk validasi aplikasi pada salinan sintetis gunakan `CASH_PROJECT=<project-restore> make deploy`, `make status` dengan project sama, lalu cek login fixture, laporan tenant, unduhan bukti dan penolakan akses lintas kas. Untuk recovery nyata pulihkan `RATE_KEY` dari escrow, batasi jaringan, cek otorisasi dan nilai kas bersama bendahara. Catat selisih waktu snapshot sampai insiden dan waktu sampai layanan sehat. Rekonsiliasi dengan posting sesudah snapshot sebelum persetujuan pemilik.
4. Untuk cutover yang disetujui, hentikan writer lama, arahkan origin project pemulihan ke domain produksi, deploy rilis kompatibel lalu ubah upstream proxy ke port loopback pemulihan. Pertahankan volume lama untuk investigasi. Uji TLS, readiness dan transaksi yang diizinkan. Catat project aktif agar timer, backup dan pembaruan berikutnya menunjuk state yang benar.

## Monitoring dan kejadian

`make status` menampilkan service, hasil readiness dan ringkasan JSON lima menit berisi jumlah request API, 5xx, 403/429, login gagal, ruang state dan umur backup terverifikasi. `make logs` mengikuti log frontend. Setiap request API terbungkus memiliki ID acak, method, status dan durasi. Log tidak memuat path, query, email, body, credential atau nominal. Docker merotasi log service. Audit tenant tetap di database.

Monitor eksternal dapat memanggil `/api/health/live` dan `/api/health/ready`. Readiness 503 memerlukan pemeriksaan tiga role DB, schema reporting, MinIO dan ClamAV PING. Periksa `dc ps`, `dc logs --tail 100 <service>`, `docker stats --no-stream`, kapasitas filesystem Docker/backup dengan `df -h` dan inode dengan `df -i`. Atur penerima alert untuk HTTP 503, lonjakan login gagal/5xx, CPU/RSS dan disk, kegagalan timer, umur backup melebihi RPO serta TLS mendekati kedaluwarsa. Ambang dan on-call ditetapkan setelah ukur beban. Bila invariant finansial rusak, hentikan mutasi, simpan bukti, minta DBA dan bendahara memeriksa transaksi serta reversal pada salinan. Jangan mengedit ledger untuk menutup selisih.

Readiness memeriksa akses runtime S3 menggunakan objek khusus `_health/ready` (conditional PUT + GET); policy storage-init membatasi akses marker itu saja di luar prefix bukti. Migrasi receipt recovery hanya memungkinkan penggantian reservasi belum final dengan ID baru; lampiran final immutable. Objek lama yang mungkin terunggah sebelum penggantian tetap privat dan dipertahankan pada backup untuk investigasi. Jangan hapus otomatis tanpa inventaris referensi dan periode retensi yang disetujui. Perubahan schema membutuhkan backup terverifikasi sebelum upgrade data lama.

Pengiriman bukti hanya mandiri: upgrade mempertahankan bukti, token historis dan keputusan verifikasi, mencabut izin penerbitan token serta eksekusi fungsi unggah token oleh role publik. Portal yang sudah mengizinkan pengiriman mandiri tetap aktif; portal yang hanya mengizinkan token harus mengaktifkan **Pengiriman bukti pembayaran mandiri** pada Transparansi. Reservasi lama yang belum final dapat menahan pengiriman tagihan yang sama sampai batas 24 jam. Verifikasi migrasi pada salinan data, termasuk bukti lama yang masih menunggu keputusan. Untuk rollback gunakan perbaikan maju atau restore terisolasi yang terverifikasi; jangan jalankan binary lama terhadap skema yang sudah menutup izin token.
