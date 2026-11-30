# MUMIX Booking
Sistem reservasi jasa dan fasilitas. [Kontrak](docs/business-process.md) · [Arsitektur](docs/architecture.md) · [Keamanan dan gap](docs/security.md).

Implementasi: platform admin, tenant, paket, langganan, katalog, sesi, jadwal, resource, reservasi publik/manual, bukti pembayaran privat, refund, reschedule, check-in, PDF/XLSX dan laporan. Fitur berada dalam baseline yang belum tervalidasi produksi. Node 24 dan PostgreSQL terpisah; MinIO privat dan ClamAV wajib untuk media. Konfigurasi lanjutan masih menggunakan editor JSON.
```sh
npm ci
npm run db:migrate
npm test
npm run lint
npm run build
```
DATABASE_URL runtime, MIGRATION_DATABASE_URL migrator, APP_ORIGIN origin tepat, BOOKING_TOKEN_SECRET unik dan stabil, S3_ENDPOINT/S3_BUCKET/S3_ACCESS_KEY/S3_SECRET_KEY, CLAMAV_HOST diperlukan. Bootstrap admin lewat stdin privat dengan npm run admin -- username. Pengujian integrasi dan E2E hanya pada database/stack disposable; jangan gunakan produksi. Belum ada hasil Node 24, PostgreSQL, Docker, scanner atau browser aktual.

## Operasi
[Runbook dan gate rilis](docs/operations.md). Operasi VPS menggunakan `make config PRODUCT=booking`, `make deploy PRODUCT=booking`, `make update PRODUCT=booking`. Node 24 berjalan dalam Docker; bootstrap admin saat deploy jika belum ada. Verifikasi lengkap dijalankan terpisah pada host pengujian. Tidak ada klaim kesiapan produksi tanpa bukti pengujian.

### Reset password admin produksi

Setelah rilis yang mendukung reset terpasang, jalankan dari root monorepo `make reset-password PRODUCT=booking` pada terminal privat. Masukkan email/username admin aktif, password baru, dan ulangi password. Password dikirim melalui stdin, bukan argumen; sesi lama dicabut. Target ini tidak membuat akun, mengaktifkan akun nonaktif, atau mereset akun pelanggan. `make admin` tetap hanya bootstrap. Jika checkout belum cocok dengan rilis, jalankan update produk terlebih dahulu.
