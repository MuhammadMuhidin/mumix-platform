# Operasi Booking (belum siap produksi)

Booking menggunakan Compose project booking, empat layanan persisten (frontend, postgres, minio, scanner) dan dua provisioner (storage-init, migrate). Database, bucket, volume, secret dan image terpisah dari produk lain. NPM terhubung external network proxy ke booking-frontend:3000, origin https://booking.mumix.biz.id. Port loopback usulan 3150; periksa konflik host dan anggaran sebelum penggunaan. Jangan expose database, MinIO, atau scanner. Nonaktifkan logging URL token privat di ingress dan batasi request upload. Jangan mengaktifkan DNS/portal publik sebelum acceptance.

## Verifikasi lokal
Pada checkout bersih dengan Node 24, Docker, browser dependencies dan akses registry:
```sh
cd apps/booking
bash infra/verify-release.sh
```
Script membuat database dan Compose project disposable acak, bukan production. Gate: npm ci/lint/unit/build, migration, runtime-role integration, readiness, browser smoke, audit, source scan, image scan. Hanya hasil sukses menghasilkan .state/booking/verification.json. Salin bukti dengan permission 0600 ke host rilis bila diverifikasi di host lain. Ini bukan tanda tangan kriptografis; reviewer harus memeriksa log nyata. Gate manual tetap diperlukan: full E2E semua aktor dan alur bisnis, cross-tenant, race payments/refunds, restore database+objects+secret pada stack disposable, review keamanan/RLS, UX, kapasitas dan beban, data retention, orphan cleanup. Lihat security.md. Jangan menyetujui gate yang belum dijalankan.

## Rilis setelah semua gate disetujui
Dari root:
```sh
make config PRODUCT=booking
# Isi semua anggaran CPU/RAM di apps/booking/.state/booking/stack.env (0600).
make config PRODUCT=booking
# Persetujuan SHA eksplisit hanya sesudah gate otomatis & manual terbukti.
make deploy PRODUCT=booking BOOKING_RELEASE_APPROVAL=<SHA> BOOKING_MANUAL_GATES_APPROVAL=<SHA>
make admin PRODUCT=booking
make status PRODUCT=booking
make verify PRODUCT=booking
```
Bootstrap admin terpisah dari deploy agar password tidak muncul di argumen atau log. Tidak ada akun default. Update dengan target update, persetujuan SHA yang baru dan bukti verifikasi baru. Jika schema berubah, backup/restore drill dan BOOKING_MIGRATION_BACKUP_APPROVAL=<SHA> wajib. Simpan password dan BOOKING_TOKEN_SECRET stabil; kehilangan secret memutus tautan status/QR. Jangan edit file migrasi yang sudah diterapkan. Jika proses deploy gagal, inspeksi status dan histori schema sebelum mencoba lagi; jangan hapus volume. Rilis internal tercatat hanya setelah readiness berhasil.

Rollback hanya untuk schema identik, image lama yang ID dan labelnya cocok, dan BOOKING_ROLLBACK_APPROVAL=<SHA lama>. Tidak ada down --volumes di operator produksi. Untuk schema berubah, gunakan restore teruji, bukan rollback otomatis. Readiness memeriksa DB, ClamAV, dan operasi tulis/baca objek kesehatan; traffic publik baru setelah HTTPS dan smoke aktual lulus. VERIFY_PUBLIC=1 hanya sesudah NPM/DNS aktif.

Status saat PR: file deployment dan gate ditulis, belum pernah dijalankan pada VPS, belum ada bukti lulus Node 24/Docker/PG/browser/scan. Jangan deploy hanya karena PR terbuka.
