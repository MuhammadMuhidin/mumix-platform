# Backup sebelum migrasi

Gunakan `make update PRODUCT=booking`, `make update PRODUCT=order`,
`make update PRODUCT=wedding`, `make update PRODUCT=cash`, atau
`make update PRODUCT=all`. Booking tidak lagi memakai
`BOOKING_MIGRATION_BACKUP_APPROVAL` untuk perubahan schema.

- Booking dan Order memakai prosedur yang sama. Operator memeriksa direktori
  serta alat PostgreSQL sebelum menghentikan frontend. Untuk schema berbeda,
  operator membuat atau memverifikasi arsip sebelum menyimpan ID di pending
  rollout. Jika histori sudah berubah, retry memerlukan bukti backup awal.
- Wedding mencatat histori keempat database dan ID container yang berjalan
  sebelum menghentikan proses penulis. Operator mengarsipkan keempat database
  jika update memasuki jalur migrasi. Validasi data bisnis dan cutover legacy
  tetap berlaku.
- Cash memeriksa alat PostgreSQL serta tujuan backup sebelum menghentikan
  frontend. Backup tetap mencakup database, objek, dan rekonsiliasi ledger.
- Landing: tidak memiliki database.

Backup baru tidak dibutuhkan untuk update Booking/Order dengan schema identik.
Wedding mengambil backup secara konservatif jika pemeriksaan histori exact
gagal. Backup lokal dibuat privat, memakai format custom pg_dump, diverifikasi
dengan pembacaan penuh pg_restore ke /dev/null, dan disimpan dengan manifest
SHA-256. Lokasi:

- apps/booking/.state/booking/migration-backups/
- apps/order/.state/order/migration-backups/
- apps/wedding/.state/migration-backups/

Direktori 0700 dan file 0600, diabaikan Git. Jangan menghapus arsip yang masih
dirujuk pending rollout. Tidak ada penghapusan otomatis; operator perlu
memantau kapasitas disk dan mengelola retensi serta salinan offsite.

Validasi arsip tidak sama dengan uji restore ke database disposable.
Backup ini hanya melindungi data/schema PostgreSQL, bukan seluruh stack,
MinIO atau konfigurasi/role global. Prosedur pemulihan dan cutover engine
existing tetap berlaku. Jangan melakukan restore otomatis ke produksi.
Jika backup gagal sebelum migrasi, operator menghidupkan kembali container
asli hanya setelah pemeriksaan identitas dan histori lulus. Container harus
sehat sebelum pemulihan dilaporkan berhasil. Wedding hanya menghidupkan
container yang sudah berjalan saat update dimulai. Setelah provisioning atau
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
