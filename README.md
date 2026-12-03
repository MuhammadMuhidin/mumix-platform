# MUMIX Platform

Monorepo untuk portal MUMIX dan produk independen. Kode, konfigurasi, lockfile, skema database, dan tes pada checkout ini adalah sumber kebenaran teknis.

| Produk | Domain | Dokumentasi |
| --- | --- | --- |
| Landing | https://www.mumix.biz.id | [Portal](apps/landing/README.md) |
| Wedding | https://wedding.mumix.biz.id | [Aturan engineering](apps/wedding/AGENTS.md) · [Proses bisnis](apps/wedding/docs/business-process.md) · [Deployment](apps/wedding/docs/vps-deployment.md) |
| Cash | https://cash.mumix.biz.id | [Aplikasi](apps/cash/README.md) · [Arsitektur](apps/cash/docs/architecture.md) · [Runbook](apps/cash/docs/operations.md) |

## Struktur
- `apps/identity`: proposed admin-only Keycloak SSO/TOTP, separate PostgreSQL and optional product launcher. [Staging runbook](apps/identity/README.md) · [Release acceptance](apps/identity/docs/acceptance.md). Not production-ready; all client defaults disabled.
- `apps/landing`: Astro static, Nginx, npm.
- `apps/wedding`: frontend, core, backend dan worker, dengan PostgreSQL, Redis dan MinIO; pnpm per service.
- `apps/cash`: modular monolith Next.js, PostgreSQL, MinIO dan ClamAV; npm.
- `apps/order`: aplikasi QR meja Mumix Order (Next.js, Prisma, PostgreSQL, MinIO); operator produksi tersedia, menunggu verifikasi rilis. [Status dan pengujian](apps/order/README.md).
- `apps/booking`: reservasi jasa/fasilitas Next.js, PostgreSQL, MinIO dan ClamAV; [status](apps/booking/README.md) · [operasi](apps/booking/docs/operations.md). Belum siap produksi.
- `infra/`: operasi per produk dan standar image/Compose.
- `.github/workflows/ci.yml`, `security.yml`, `release.yml`: gate CI berbasis perubahan produk, keamanan, dan rilis manual.

Produk memiliki build context, deployment, data, sesi dan credential terpisah. Hanya ingress menggunakan jaringan bersama jika dikonfigurasi.

## Operasi dari root

```sh
make help
make config PRODUCT=landing
make status PRODUCT=wedding
make verify PRODUCT=cash
```

Target tersedia: `config`, `status`, `verify`, `build`, `deploy`, `update`, `restart`, `rollback`. Gunakan satu produk eksplisit. `config` menginisialisasi konfigurasi privat pada instalasi kosong; `deploy` dan `update` melakukan build bila diperlukan dan verifikasi internal, serta membutuhkan persetujuan dan konfigurasi operator; lihat [runbook platform](infra/deploy/README.md), [Compose](infra/compose/README.md), dan [standar image](infra/docker/README.md).

## Pengembangan dan verifikasi

Jalankan perintah lokal dari direktori produk masing-masing. Landing: `npm ci`, `npm run build`, `npm test`. Wedding: ikuti AGENTS dan lockfile service; validasi Compose dengan `docker compose --env-file .env.example --profile provision config --quiet`. Cash: `npm ci`, `make test` (memerlukan Docker).

CI memilih gate Landing, Wedding, Cash dan operasi. Source security berlaku untuk produk terpilih, scan image menggunakan image yang sudah dibangun, dan tes engine Prisma offline dijalankan dalam job E2E Wedding. Rilis Cash hanya dikemas melalui workflow Release pada main setelah tes dan scan Cash; gunakan artefak hanya setelah verifikasi platform lulus. Hasil CI/tes berlaku untuk revisi yang diuji saja. Keberadaan kode dan dokumentasi bukan bukti bahwa layanan telah dideploy atau siap produksi. Riwayat perubahan tersedia melalui Git dan PR.

Booking menggunakan gate lokal terisolasi (apps/booking/infra/verify-release.sh), bukan bukti CI lulus. Domain publik belum diaktifkan oleh PR.
