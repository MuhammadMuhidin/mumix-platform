# MUMIX Platform

Monorepo aplikasi independen, dengan kode, konfigurasi, lockfile, schema/migrasi dan tes sebagai sumber implementasi.

| Produk | Domain | Stack dan dokumentasi |
| --- | --- | --- |
| Landing | https://www.mumix.biz.id | [Astro static, Nginx](apps/landing/README.md) |
| Kas (`cash`) | https://cash.mumix.biz.id | [Next.js, PostgreSQL, MinIO, ClamAV](apps/cash/README.md) · [AGENTS](apps/cash/AGENTS.md) |
| Resto (`order`) | https://order.mumix.biz.id | [Next.js, Prisma, PostgreSQL, MinIO](apps/order/README.md) · [AGENTS](apps/order/AGENTS.md) |
| Reservasi (`booking`) | https://booking.mumix.biz.id | [Next.js, PostgreSQL, MinIO, ClamAV](apps/booking/README.md) · [AGENTS](apps/booking/AGENTS.md) |
| Kos (`kos`) | https://kos.mumix.biz.id (target) | [Next.js, PostgreSQL](apps/kos/README.md) · [AGENTS](apps/kos/AGENTS.md) |
| Laundry (`laundry`) | https://laundry.mumix.biz.id (target) | [Next.js, PostgreSQL](apps/laundry/README.md) · [AGENTS](apps/laundry/AGENTS.md) |
| Absen (`absen`) | https://absen.mumix.biz.id (target) | [Next.js, PostgreSQL](apps/absen/README.md) · [AGENTS](apps/absen/AGENTS.md) |

Nama publik baru tidak mengubah identifier CLI, domain aktif, volume, atau project Compose. Kos, Laundry dan Absen mengikuti [40 keputusan bisnis](PRODUCTS.md) dan ditambahkan ke registry deployment serta CI. Rilis publik ketiganya menunggu hasil Full CI, acceptance, restore drill, dan verifikasi HTTPS; perubahan kode bukan bukti deployment.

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

Gunakan lockfile dan tes tiap produk. Platform CI (`.github/workflows/ci.yml`) adalah satu-satunya workflow aktif, dijalankan manual pada runner WSL khusus dengan pilihan produk, `shared` (hanya Shared Platform), atau `all` (default). Pada satu runner LENOVO berlabel `mumix-v1-wsl`, tujuh job produk dan Shared Platform mengantre satu per satu setelah Preparation. Finish memeriksa hasil semua job yang dipilih dan kebersihan Docker khusus CI. Biarkan WSL aktif sampai Finish selesai. Setiap worker menjalankan Setup → Lint → Typecheck → Unit Test → Build → Integration Test → Playwright E2E → Security Scan → Cleanup; Final Verification memastikan tidak ada resource CI tersisa. Security Scan mencakup source, dependensi dan image sesuai produk; HIGH/CRITICAL tetap memblokir verifikasi. CI Light tidak lagi tersedia sebagai workflow. Manual acceptance dan latihan backup/restore tetap terpisah. Gunakan image dari revisi yang lulus CI dan lakukan backup sebelum perubahan produksi. Reservasi dan tiga produk baru juga punya gate lokal, misalnya `apps/booking/infra/verify-release.sh`. Hasil tes hanya berlaku untuk revisi yang diuji; bukan bukti deploy atau production readiness.

Reservasi memakai tiga koneksi runtime terpisah sejak migrasi 0018. Untuk instalasi lama, ikuti [prosedur cutover dan pemulihan](infra/deploy/MIGRATION-BACKUPS.md#cutover-reservasi-0018). Pertahankan konfigurasi, arsip dan state asli.

## Siklus kata sandi akun

Admin dan pelanggan memakai cookie sesi terpisah per produk. Resto, Reservasi dan Kas menggunakan `/login` dengan role ditentukan dari kredensial. Staf dan kasir masuk melalui area pelanggan dengan role dan batas akses operasional yang sama. Cookie lama diabaikan. Pengguna dari rilis sebelumnya perlu masuk kembali. Cookie baru memakai prefiks `__Host-`, Secure, HttpOnly, Path=/, dan SameSite sesuai produk. Produksi memakai HTTPS dan fixture browser memakai loopback.

| Tindakan pelanggan | Tautan email | Hasil |
| --- | --- | --- |
| Pengaturan pertama | 24 jam | Email terverifikasi saat kata sandi tersimpan. Pelanggan masuk secara manual. |
| Ubah email oleh admin | 30 menit | Identitas saat ini berlaku hingga pelanggan mengonfirmasi lewat POST. Email baru terverifikasi. Sistem mencabut sesi pelanggan dan tautan kata sandi lama. Kata sandi tetap berlaku. |
| Reset oleh pelanggan atau admin | 30 menit | Kata sandi lama berlaku hingga penggantinya tersimpan. Sistem mencabut sesi pelanggan dan meminta pelanggan masuk kembali. |
| Ganti kata sandi di menu Akun | — | Sistem memvalidasi kata sandi saat ini, mencabut seluruh sesi pelanggan dan tautan pemulihan, lalu meminta login ulang. |

Admin dapat mengirim ulang atau membatalkan konfirmasi. Sistem mengirim pemberitahuan keamanan ke alamat lama jika identitas saat ini berupa email. Pelanggan legacy Resto dan Reservasi masih dapat memakai nama pengguna selama perubahan menunggu konfirmasi. Akun yang masih menunggu pengaturan pertama menerima tautan pengaturan baru setelah perubahan email dikonfirmasi. Akun tanpa bukti verifikasi yang tercatat tampil sebagai **Belum terverifikasi**. Status **Diterima server email** menandakan penerimaan SMTP. Status akun, pengiriman, verifikasi email, kata sandi, perubahan email dan langganan dicatat terpisah.

Terapkan migrasi aditif `confirm_customer_email` sebelum versi baru menerima trafik. Migrasi menambah metadata dan memperluas tabel token. Hash kata sandi, ID akun, tenant, data bisnis dan langganan tetap utuh. Hentikan versi lama sebelum versi baru menangani perubahan akun. Untuk pemulihan setelah migrasi, gunakan perbaikan maju. Restore ke snapshot sebelum migrasi memerlukan rekonsiliasi perubahan akun dan bisnis yang terjadi setelah snapshot.

Staf dan kasir tetap menggunakan kredensial operasional masing-masing. Pemulihan admin tersedia melalui CLI. [Konfigurasi SMTP](infra/README.md#smtp-pelanggan) · [Pemulihan admin](infra/README.md#pemulihan-admin)

### Shared scanner

Resto, Reservasi dan Kas menggunakan satu ClamAV produksi. Jalankan `make scanner-deploy` dan `make scanner-verify` sebelum rollout. Landing tidak memakai scanner. Lihat [panduan operasi dan cutover](infra/scanner/README.md). CI manual tetap memiliki delapan tahap per produk; tiap runner menggunakan scanner disposable dengan image yang sama dan pengujian file bersih/EICAR.
