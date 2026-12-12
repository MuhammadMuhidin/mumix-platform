# Backup sebelum migrasi

Gunakan `make update PRODUCT=booking`, `make update PRODUCT=order`,
`make update PRODUCT=wedding`, `make update PRODUCT=cash`, atau
`make update PRODUCT=all`. Booking tidak lagi memakai
`BOOKING_MIGRATION_BACKUP_APPROVAL` untuk perubahan schema.

- Booking dan Order: sebelum migrasi beda schema, hentikan frontend, buat
  arsip PostgreSQL dari database aktif, verifikasi, lalu simpan ID backup di
  pending rollout. Retry memeriksa checksum arsip lama. Jika schema telah
  berubah tetapi tidak ada bukti backup awal, operasi ditolak.
- Wedding: setelah writers dihentikan dan baseline tervalidasi, jika histori
  belum identik dengan checkout, arsipkan keempat database sebelum provisioning
  atau migrasi. Snapshot dan guard existing tetap dipakai.
- Cash: tetap memakai mekanisme backup database dan objek existing.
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
Jika backup gagal, migrasi dihentikan. Order memeriksa akses direktori dan
ketersediaan alat PostgreSQL sebelum menghentikan frontend. Jika pembuatan
atau verifikasi arsip gagal setelah frontend berhenti, operator Order memulai
kembali container asli hanya jika image cocok dengan rilis aktif dan histori
migrasi masih sama. Untuk kegagalan lama dengan rollout tertunda, jalankan
`make restart PRODUCT=order` dari checkout yang sudah memuat guard ini.
Arsip sebelumnya dipertahankan, tetapi snapshot yang dibuat sebelum penulisan
dilanjutkan tidak boleh dipakai pada retry. Periksa pesan langkah yang gagal
dan ruang disk sebelum mengulang update. Jika pesan menyebut direktori induk
`.state`, cek owner dan mode dengan `stat -c '%U %a %n' apps/order/.state`.
Direktori lama hanya dapat dipakai jika dimiliki operator dan tidak bisa ditulis
oleh grup atau publik. Jangan hapus volume atau state pending.

Sebelum merge, jalankan gate produk dan uji backup/restore serta retry terhadap
engine PostgreSQL produk di lingkungan disposable. Tes kontrak lokal tersedia
melalui `python3 -B infra/deploy/test-migration-backup.py` dan
`python3 -B apps/order/infra/test-ops.py`. Jangan menggunakan database produksi
sebagai fixture.
