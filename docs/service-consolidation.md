# Konsolidasi service wedding

Target runtime: frontend, backend, core, media, worker, postgres, redis-app, redis-queue, minio, minio-init. Sembilan service reguler dan satu provisioning. Backend mengemas order dan invitation dalam satu image dan container dengan dua proses Node yang disupervisi. Source packages, lockfiles dan Prisma histories tetap terpisah. Media dan worker memakai image yang sama. PostgreSQL satu cluster dengan empat database dan role terpisah. Redis aplikasi menggunakan ACL; queue tetap sendiri.

## Fresh deployment
Perubahan topology ini sengaja mendukung fresh deploy, sesuai keputusan pemilik repository. Tidak ada migrasi otomatis dari empat volume PostgreSQL lama. Backup dan verifikasi data yang masih dibutuhkan sebelum reset; jangan menggunakan global prune jika VPS juga menjalankan proyek lain. Script menolak volume database legacy dengan label project yang sama, tidak menghapus volume, dan tidak memindahkan data secara diam-diam. Gunakan project/host yang bersih atau rencanakan migrasi manual.

Isi .env seperti biasa; POSTGRES_PASSWORD baru dihasilkan jika belum ada. Jalankan make deploy. Reverse proxy bisa menggunakan frontend:3000 atau alias web-frontend:3000.

## Build
Empat target image aplikasi, enam target runtime/provisioning build termasuk MinIO. Empat image migrasi dikunci berdasarkan schema, migrations, lockfile dan Dockerfile. Order/invitation masih mempunyai dua tahap compile agar kontrak dan schema tidak berubah. Update hanya membangun tag yang belum tersedia; FORCE_BUILD=1 memaksa build dengan layer cache. BuildKit berbagi cache pnpm antar image aplikasi dan migrasi, serta cache Go modules/compiler antar MinIO dan MC. Cold build tetap mengompilasi MinIO/MC dari source; jangan prune cache setiap update. Tidak ada klaim benchmark sebelum pengukuran VPS.

## Verification
CI harus lulus: checks semua source packages, konfigurasi Compose 10 service, kesehatan kedua listener backend, shared media image, PostgreSQL migrations, deny cross-domain CONNECT, Redis ACL denial, admin login dan Playwright. Jalankan security gate; lakukan fresh deploy pada staging sebelum production. 
