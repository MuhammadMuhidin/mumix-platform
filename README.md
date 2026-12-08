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

Gunakan lockfile dan tes tiap produk; Landing npm ci + npm ci --prefix tooling/lint/typecheck/build/test, Wedding pnpm per service dan Compose provision, Cash npm ci/make test (Docker), Order dan Booking ikuti release gate masing-masing. Platform CI (`.github/workflows/ci.yml`) menyediakan gate Landing/Wedding/Cash/Order/Booking/operations. Trigger push/PR saat ini dinonaktifkan karena kuota; jalankan workflow_dispatch dengan pilihan produk atau all. Saat trigger otomatis diaktifkan kembali, gate dipilih berdasarkan perubahan; source security dan scan image sesuai gate. CI rutin mengikuti Setup → Lint → Typecheck → Unit Test → Build → Integration Test → Security Scan → Cleanup → Final Verification. Hanya Platform CI tersedia di GitHub Actions; browser E2E dan latihan backup/restore dijalankan secara lokal pada stack disposable bila diperlukan. Tidak ada workflow release atau kemasan image otomatis. Security Scan mencakup source, dependensi dan image sesuai produk. Kerentanan HIGH/CRITICAL tetap memblokir verifikasi. Gunakan image dari revisi yang telah lulus CI, verifikasi identitas image dan lakukan backup sebelum perubahan produksi. Booking juga punya gate lokal `apps/booking/infra/verify-release.sh`. Hasil tes berlaku hanya untuk revisi yang diuji; kode/dokumen/container sehat bukan bukti deploy atau production readiness. Riwayat perubahan di Git/PR; kontrak, keamanan, atribusi dan runbook aktif di README produk.

## Siklus kata sandi akun

Berlaku untuk Wedding, Cash, Order dan Booking, dengan autentikasi, data dan sesi masing-masing tetap independen.

- Pelanggan/pemilik baru atau direset (termasuk kasir Order dan staf Booking) mendapat kata sandi sementara 24 jam, CSPRNG 32 byte (64 hex), diterbitkan server setelah transaksi berhasil, disimpan sebagai hash Argon2id. Form provisioning tidak menerima password pilihan operator; admin platform memakai CLI bootstrap/reset terpisah.
- Sesi login pertama terbatas sampai password pribadi 15–128 karakter, berbeda dan dikonfirmasi; tidak perlu input ulang password sementara. Akun aktif lama tidak dipaksa ganti melalui migrasi.
- Ganti mandiri melalui menu akun memerlukan password saat ini dan konfirmasi password baru. Reset/ganti mencabut sesi lama dan dicatat dalam audit; jangan simpan atau log credential plaintext.
- Pemulihan admin produksi mengikuti [runbook operator](infra/README.md#pemulihan-admin).

### Shared scanner

Wedding, Order, Booking dan Cash menggunakan satu ClamAV produksi. Jalankan `make scanner-deploy` dan `make scanner-verify` sebelum rollout. Landing tidak memakai scanner. Lihat [panduan operasi dan cutover](infra/scanner/README.md). CI manual tetap memiliki delapan tahap per produk; tiap runner menggunakan scanner disposable dengan image yang sama dan pengujian file bersih/EICAR.
