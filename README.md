# MUMIX Platform

Monorepo aplikasi independen, dengan kode, konfigurasi, lockfile, schema/migrasi dan tes sebagai sumber implementasi.

| Produk | Domain | Stack dan dokumentasi |
| --- | --- | --- |
| Landing | https://www.mumix.biz.id | [Astro static, Nginx](apps/landing/README.md) |
| Wedding | https://wedding.mumix.biz.id | [Frontend, core, backend, worker; PostgreSQL, Redis, MinIO](apps/wedding/README.md) · [AGENTS](apps/wedding/AGENTS.md) |
| Cash | https://cash.mumix.biz.id | [Next.js, PostgreSQL, MinIO, ClamAV](apps/cash/README.md) · [AGENTS](apps/cash/AGENTS.md) |
| Order | https://order.mumix.biz.id | [Next.js, Prisma, PostgreSQL, MinIO](apps/order/README.md) · [AGENTS](apps/order/AGENTS.md) |
| Booking | https://booking.mumix.biz.id | [Next.js, PostgreSQL, MinIO, ClamAV](apps/booking/README.md) · [AGENTS](apps/booking/AGENTS.md) |

Setiap produk memiliki build context, deployment, data, sesi dan credential terpisah; hanya ingress memakai network bersama. [Aturan engineering](AGENTS.md), [operasi/Compose/image](infra/README.md), [design system](design-system/README.md).

## Operasi dari root

```sh
make help
make config PRODUCT=cash
make deploy PRODUCT=cash
make status PRODUCT=cash
make verify PRODUCT=cash
git pull --ff-only
make update PRODUCT=cash
```
Ganti PRODUCT dengan satu produk eksplisit. Target lain: build, resources, restart, rollback, admin, reset-password, logs, images. Config hanya menginisialisasi/memvalidasi konfigurasi privat; deploy/update build bila perlu, rollout dan verifikasi internal. Backup/persetujuan migrasi sesuai produk; lihat runbook. VERIFY_PUBLIC=1 memeriksa HTTPS publik. Jangan ganti secret atau hapus volume existing.

## Pengembangan dan rilis

Gunakan lockfile dan tes tiap produk; Landing npm ci/build/test, Wedding pnpm per service dan Compose provision, Cash npm ci/make test (Docker), Order dan Booking ikuti release gate masing-masing. CI memilih gate berdasarkan perubahan Landing/Wedding/Cash/Order/Booking/operations; source security dan scan image sesuai gate, E2E Wedding menguji Prisma offline. Rilis Cash melalui workflow Release pada main setelah tes/scan; gunakan artefak setelah verifikasi. Booking juga punya gate lokal `apps/booking/infra/verify-release.sh`. Hasil tes berlaku hanya untuk revisi yang diuji; kode/dokumen/container sehat bukan bukti deploy atau production readiness. Riwayat perubahan di Git/PR; kontrak, keamanan, atribusi dan runbook aktif di README produk.
