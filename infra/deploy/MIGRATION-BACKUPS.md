# Backup sebelum migrasi

Runbook ini berlaku untuk Kas (`cash`), Resto (`order`), Reservasi (`booking`), Kos (`kos`), Laundry (`laundry`), dan Absen (`absen`); gunakan ID teknis existing pada perintah dan state backup.

Gunakan `make update PRODUCT=booking`, `make update PRODUCT=order`,
`make update PRODUCT=cash`, atau
`make update PRODUCT=all`. Booking tidak lagi memakai
`BOOKING_MIGRATION_BACKUP_APPROVAL` untuk perubahan schema.

- Booking, Order, Kos, Laundry, dan Absen memakai prosedur yang sama. Operator memeriksa direktori
  serta alat PostgreSQL sebelum menghentikan frontend. Untuk schema berbeda,
  operator membuat atau memverifikasi arsip sebelum menyimpan ID di pending
  rollout. Jika histori sudah berubah, retry memerlukan bukti backup awal.
- Cash memeriksa alat PostgreSQL serta tujuan backup sebelum menghentikan
  frontend. Backup tetap mencakup database, objek, dan rekonsiliasi ledger.
- Landing: tidak memiliki database.

Backup baru tidak dibutuhkan untuk update Booking/Order/Kos/Laundry/Absen dengan schema identik.
Backup lokal dibuat privat, memakai format custom pg_dump, diverifikasi
dengan pembacaan penuh pg_restore ke /dev/null, dan disimpan dengan manifest
SHA-256. Lokasi:

- apps/booking/.state/booking/migration-backups/
- apps/order/.state/order/migration-backups/
- apps/kos/.state/kos/migration-backups/
- apps/laundry/.state/laundry/migration-backups/
- apps/absen/.state/absen/migration-backups/

Direktori 0700 dan file 0600, diabaikan Git. Jangan menghapus arsip yang masih
dirujuk pending rollout. Tidak ada penghapusan otomatis; operator perlu
memantau kapasitas disk dan mengelola retensi serta salinan offsite.

Validasi arsip tidak sama dengan uji restore ke database disposable.
Backup ini hanya melindungi data/schema PostgreSQL, bukan seluruh stack,
MinIO atau konfigurasi/role global. Prosedur pemulihan dan cutover engine
existing tetap berlaku. Jangan melakukan restore otomatis ke produksi.
Jika backup gagal sebelum migrasi, operator menghidupkan kembali container
asli hanya setelah pemeriksaan identitas dan histori lulus. Container harus
sehat sebelum pemulihan dilaporkan berhasil. Setelah provisioning atau
migrasi dimulai, pemulihan mengikuti guard native produk.

Untuk Order dan Booking yang terlanjur tertahan sebelum migrasi, gunakan
`make restart PRODUCT=order` atau `make restart PRODUCT=booking` dari
checkout yang sudah memuat guard ini. Operator memeriksa image dan histori
rilis aktif. Jika ada snapshot yang dirujuk pending rollout, operator melepas
referensinya sebelum memulai frontend. Arsip tetap disimpan dan retry
mengambil snapshot baru. Periksa langkah yang gagal dan ruang disk sebelum
mengulang update. Untuk izin direktori induk, gunakan
`stat -c '%U %a %n' apps/<produk>/.state` dengan produk yang sesuai. Direktori
harus dimiliki operator dan tidak dapat ditulis grup atau publik.

Sebelum merge, jalankan gate produk dan uji backup/restore serta retry terhadap
engine PostgreSQL produk di lingkungan disposable. Tes kontrak lokal tersedia
melalui `python3 -B infra/deploy/test-migration-backup.py` dan
`python3 -B apps/order/infra/test-ops.py`. Jangan menggunakan database produksi
sebagai fixture.

Shared state preflight berjalan sebelum build/deploy/update: owner harus UID operator,
symlink ditolak, dan direktori privat wajib 0700. Induk lama Order/Booking 0755
tetap diterima selama tidak writable oleh grup/publik. Landing tidak memiliki
state backup. Preflight tidak mengubah izin, owner, arsip atau volume existing.
Perbaiki hanya path yang dilaporkan setelah memeriksa owner dan jenis direktori;
jalankan make sebagai operator, bukan sudo. Cash recovery override tetap terpisah.

## Cutover Reservasi 0018

1. Simpan konfigurasi 0600, state, kunci SMTP dan token, database serta objek privat asli. Pastikan salinan dapat dipulihkan. Selesaikan rollout pending pada revisi yang sesuai sebelum memulai upgrade. Jangan mengganti engine pada volume lama.
2. Jalankan `make config PRODUCT=booking`. Operator menerima satu file asli, `.env` atau `.state/booking/stack.env`. Jika hanya kredensial lama tersedia, operator menambahkan CONTROL_PASSWORD, TENANT_PASSWORD dan PUBLIC_PASSWORD unik sekali. Ia mempertahankan MIGRATOR_PASSWORD dan RUNTIME_PASSWORD. Jika sebagian kunci hilang, pulihkan salinan lengkap. Simpan salinan konfigurasi yang sudah diperluas sebelum update.
3. `make update PRODUCT=booking` memverifikasi rilis dan histori sebelumnya, menghentikan frontend, memeriksa backup, lalu menyediakan role melalui stdin. Operator menguji login pada database yang sama sebelum migrasi mengubah grant. SQL 0018 mencabut akses lama dalam transaksi. Setelah ketiga pool lulus pemeriksaan, operator menolak sesi legacy aktif, menetapkan `booking_runtime NOLOGIN PASSWORD NULL` dan mencabut CONNECT. Nama role tetap tersedia untuk replay migrasi historis.
4. Jalankan `make verify PRODUCT=booking` dan periksa `python3 -B infra/deploy/database-security.py booking`. Uji login, isolasi tenant, katalog, token privat dan rekonsiliasi sebelum membuka trafik.
5. Bila gagal, pertahankan pending, arsip dan konfigurasi. Periksa checksum, kredensial dan sesi lama. Hentikan klien lama secara terkontrol, perbaiki sumber masalah lalu ulangi update pada revisi yang kompatibel. Role yang sudah ada tidak diganti sandinya. Setelah perubahan schema, jangan menyalakan image lama atau memberi ulang akses legacy. Bila perlu memulihkan rilis sebelumnya, pulihkan database dan objek yang cocok di lingkungan terisolasi dengan konfigurasi dan image rilis tersebut. Verifikasi integritas dan rencanakan rekonsiliasi sebelum cutover.
