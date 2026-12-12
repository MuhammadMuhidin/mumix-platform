# MUMIX Platform

Monorepo aplikasi independen, dengan kode, konfigurasi, lockfile, schema/migrasi dan tes sebagai sumber implementasi.

| Produk | Domain | Stack dan dokumentasi |
| --- | --- | --- |
| Landing | https://www.mumix.biz.id | [Astro static, Nginx](apps/landing/README.md) |
| Wedding | https://wedding.mumix.biz.id | [Frontend modular, worker, PostgreSQL, Redis Queue, MinIO](apps/wedding/README.md) · [AGENTS](apps/wedding/AGENTS.md) |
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
make update PRODUCT=cash
```
Ganti PRODUCT dengan satu produk eksplisit. Target lain: build, resources, restart, rollback, admin, reset-password, logs, images. Config hanya menginisialisasi/memvalidasi konfigurasi privat; deploy/update build bila perlu, rollout dan verifikasi internal. Backup database sebelum perubahan schema berjalan otomatis; kegagalan menghentikan migrasi. Lihat [panduan backup migrasi](infra/deploy/MIGRATION-BACKUPS.md). VERIFY_PUBLIC=1 memeriksa HTTPS publik. Jangan ganti secret atau hapus volume existing.

## Pengembangan dan rilis

Gunakan lockfile dan tes tiap produk; Landing npm ci + npm ci --prefix tooling/lint/typecheck/build/test, Wedding pnpm per service dan Compose provision, Cash npm ci/make test (Docker), Order dan Booking ikuti release gate masing-masing. Platform CI (`.github/workflows/ci.yml`) menyediakan gate Landing/Wedding/Cash/Order/Booking/operations. Trigger push/PR saat ini dinonaktifkan karena kuota; jalankan workflow_dispatch dengan pilihan produk atau all. Saat trigger otomatis diaktifkan kembali, gate dipilih berdasarkan perubahan; source security dan scan image sesuai gate. CI rutin mengikuti Setup → Lint → Typecheck → Unit Test → Build → Integration Test → Security Scan → Cleanup → Final Verification. GitHub Actions juga menyediakan Lightweight CI manual untuk pemeriksaan source dan integrasi terbatas pada runner ephemeral. Browser E2E dan latihan backup/restore dijalankan pada stack disposable. Tidak ada workflow release atau kemasan image otomatis. Security Scan mencakup source, dependensi dan image sesuai produk. Kerentanan HIGH/CRITICAL tetap memblokir verifikasi. Gunakan image dari revisi yang telah lulus CI, verifikasi identitas image dan lakukan backup sebelum perubahan produksi. Booking juga punya gate lokal `apps/booking/infra/verify-release.sh`. Hasil tes berlaku hanya untuk revisi yang diuji; kode/dokumen/container sehat bukan bukti deploy atau production readiness. Riwayat perubahan di Git/PR; kontrak, keamanan, atribusi dan runbook aktif di README produk.

## Siklus kata sandi akun

Admin dan pelanggan memakai cookie sesi terpisah per produk. Wedding memakai `/admin/login` dan `/dashboard/login`. Di Order, Booking dan Cash, buka **Masuk admin** dari `/login`. Staf dan kasir masuk melalui area pelanggan dengan role dan batas akses operasional yang sama. Cookie lama diabaikan. Pengguna dari rilis sebelumnya perlu masuk kembali. Cookie baru memakai prefiks `__Host-`, Secure, HttpOnly, Path=/, dan SameSite sesuai produk. Produksi memakai HTTPS dan fixture browser memakai loopback.

| Tindakan pelanggan | Tautan email | Hasil |
| --- | --- | --- |
| Pengaturan pertama | 24 jam | Email terverifikasi saat kata sandi tersimpan. Pelanggan masuk secara manual. |
| Ubah email oleh admin | 30 menit | Identitas saat ini berlaku hingga pelanggan mengonfirmasi lewat POST. Email baru terverifikasi. Sistem mencabut sesi pelanggan dan tautan kata sandi lama. Kata sandi tetap berlaku. |
| Reset oleh pelanggan atau admin | 30 menit | Kata sandi lama berlaku hingga penggantinya tersimpan. Sistem mencabut sesi pelanggan dan meminta pelanggan masuk kembali. |
| Ganti kata sandi di menu Akun | — | Sistem memvalidasi kata sandi saat ini, mencabut seluruh sesi pelanggan dan tautan pemulihan, lalu meminta login ulang. |

Admin dapat mengirim ulang atau membatalkan konfirmasi. Sistem mengirim pemberitahuan keamanan ke alamat lama jika identitas saat ini berupa email. Pelanggan legacy Order dan Booking masih dapat memakai nama pengguna selama perubahan menunggu konfirmasi. Akun yang masih menunggu pengaturan pertama menerima tautan pengaturan baru setelah perubahan email dikonfirmasi. Akun tanpa bukti verifikasi yang tercatat tampil sebagai **Belum terverifikasi**. Status **Diterima server email** menandakan penerimaan SMTP. Status akun, pengiriman, verifikasi email, kata sandi, perubahan email dan langganan dicatat terpisah.

Terapkan migrasi aditif `confirm_customer_email` sebelum versi baru menerima trafik. Migrasi menambah metadata dan memperluas tabel token. Hash kata sandi, ID akun, tenant, data bisnis dan langganan tetap utuh. Hentikan versi lama sebelum versi baru menangani perubahan akun. Untuk pemulihan setelah migrasi, gunakan perbaikan maju. Restore ke snapshot sebelum migrasi memerlukan rekonsiliasi perubahan akun dan bisnis yang terjadi setelah snapshot.

Staf dan kasir tetap menggunakan kredensial operasional masing-masing. Pemulihan admin tersedia melalui CLI. [Konfigurasi SMTP](infra/README.md#smtp-pelanggan) · [Pemulihan admin](infra/README.md#pemulihan-admin)

### Shared scanner

Wedding, Order, Booking dan Cash menggunakan satu ClamAV produksi. Jalankan `make scanner-deploy` dan `make scanner-verify` sebelum rollout. Landing tidak memakai scanner. Lihat [panduan operasi dan cutover](infra/scanner/README.md). CI manual tetap memiliki delapan tahap per produk; tiap runner menggunakan scanner disposable dengan image yang sama dan pengujian file bersih/EICAR.
