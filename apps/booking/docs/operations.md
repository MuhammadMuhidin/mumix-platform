# Operasi Booking

Compose project booking: container permanen booking-frontend, booking-postgres, booking-minio, booking-scanner (tanpa suffix -1), serta provisioner storage-init dan migrate. Nama mengikuti COMPOSE_PROJECT_NAME agar stack disposable tetap terisolasi; `compose run --rm` memakai nama sementara unik. Compose dapat membuat ulang container lama dengan nama baru; volume tetap sama. NPM pada network proxy menuju booking-frontend:3000, origin https://booking.mumix.biz.id. Port loopback default 3150. Data dan secret terisolasi; jangan expose database, MinIO, scanner atau log token privat di ingress.

## Instalasi dan update VPS
Dari root repository, Python 3, Git, Make dan Docker Compose v2 diperlukan; Node.js host tidak diperlukan.
```sh
make config PRODUCT=booking
# Isi FRONTEND, POSTGRES, MINIO, SCANNER dengan suffix _CPUS/_MEMORY di apps/booking/.env (0600).
# Existing: .state/booking/stack.env tetap diterima jika .env belum ada; pindahkan file asli, jangan buat secret baru.
# Terapkan resource aktif: make resources PRODUCT=booking
# Isi WHATSAPP_NUMBER=628... (nomor admin yang sah, tanpa +) untuk mengaktifkan Pilih paket.
# Jika kosong, tombol tetap terlihat tetapi dinonaktifkan.
make config PRODUCT=booking
make deploy PRODUCT=booking
make status PRODUCT=booking
make verify PRODUCT=booking
```
Operator membangun image melalui Docker, memeriksa checksum migrasi aktual, menjalankan migrasi, bootstrap admin jika belum ada (password via stdin), lalu menunggu readiness sebelum mencatat release. Akun, volume dan secret existing tidak direset. `make admin PRODUCT=booking` adalah bootstrap cadangan, bukan reset password.
```sh
git pull --ff-only
make update PRODUCT=booking
make verify PRODUCT=booking
```
Update rutin tidak memerlukan SHA approval atau verification.json. Untuk update yang mengubah schema, siapkan backup/restore terverifikasi lalu gunakan `BOOKING_MIGRATION_BACKUP_APPROVAL="$(git rev-parse HEAD)" make update PRODUCT=booking`. Jangan edit migrasi lama. Rollout pending dapat diulang pada revisi yang sama atau descendant dengan aksi dan manifest migrasi identik. Jika gagal, periksa logs/status; jangan hapus pending.json atau volume. Restart/rollback ditolak selama pending. Rollback hanya jika checksum schema dan identitas image lama cocok; `make rollback PRODUCT=booking`. VERIFY_PUBLIC=1 hanya setelah routing HTTPS aktif.

## Verifikasi terpisah sebelum rilis publik
Pada checkout bersih dengan Node 24, Docker, dependensi browser dan akses registry:
```sh
cd apps/booking
bash infra/verify-release.sh
```
Stack disposable acak menjalankan npm ci/lint/unit/build, operator test, migrasi, integrasi runtime-role, readiness, browser smoke, audit dan scan. verification.json tetap bukti hasil otomatis, bukan prasyarat CLI deploy. Jangan membuat bukti palsu. Operator checks tidak menggantikan full E2E, cross-tenant, race payments/refunds, restore database+objects+secret, security review, UX dan load acceptance. Lihat security.md; jangan buka traffic publik sebelum gate tersebut lulus.
