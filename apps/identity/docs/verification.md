# Bukti verifikasi Identity

Baseline main `735f55e73b64f519b2d68f0b938588e1e3e1ed96`. Basis PR `02ed352cee09d44b31b11be7b3af4174a4dc6f56`. Runner Linux memakai Node 24.22.3, npm 11.19.1, pnpm 11.25.0, Keycloak 26.8.2, PostgreSQL 17.12 dan Chromium. Semua akun, database, DNS, sertifikat dan listener pengujian berada di staging disposable.

| Pemeriksaan | Bukti eksekusi |
| --- | --- |
| Landing | Build Astro dan 13 unit test lulus. |
| Booking | Build Next.js, 96 unit test dan 31 integrasi PostgreSQL lulus. ESLint masih gagal pada komponen alur bisnis yang sudah ada. |
| Order | Build Next.js, typecheck, ESLint dan 36 unit test lulus. Suite SQL dan concurrency lulus pada PostgreSQL lokal setelah runner memasang migrasi password dan SSO sebelum tes autentikasi. |
| Cash | Build Next.js, typecheck, 16 unit test dan 8 tes security/RLS lulus. ESLint masih gagal pada komponen pengaturan dan fixture lama. |
| Wedding | Build, typecheck, ESLint, Knip dan unit test lulus untuk lima service. Frontend 62 tes. Auth Service 19 unit test dan 13 integrasi PostgreSQL/Redis. Redis lokal memakai 8.0.2. ACL dan Compose Redis 7 produksi tetap memerlukan drill. |
| Identity | Gate statis dan tes portal lulus. Playwright pada Keycloak asli membuktikan enrollment, penolakan OTP salah dan OTP terpakai, recovery code sekali pakai, dan satu sesi SSO dengan AMR serta role yang sesuai pada empat client. Callback pada suite Keycloak ini disimulasikan. Build image portal lulus dengan CA proxy melalui BuildKit secret, ID image `sha256:5e174dca58cae27908ddc21c770631155dd40a33403118b29d3bf83946bbbe5d`. |
| Playwright produk | Booking owner tetap aktif saat sesi admin terbit di Booking, Order, Cash, dan Wedding. Keempat dashboard merespons refresh. Logout menghasilkan satu tombstone pada setiap database Booking, Order, dan Cash, serta pada Redis Wedding. Database produk SQL tidak mengembalikan sesi aktif untuk SID yang dicabut. Retest browser pascalogout mencapai batas 180 detik sebelum menyelesaikan seluruh pemeriksaan. Gate browser pascalogout tetap BLOCKED. |
| Migrasi | Install dan rerun Booking, Order, Cash dan Wedding Auth lulus pada database kosong. Migrasi SSO juga diterapkan pada empat database sintetis berisi akun sebelum migrasi. ID, status dan histori audit yang diuji tetap ada. Manifest SHA-256 Cash cocok. |
| Backup/restore | Backup PostgreSQL terenkripsi GPG dipulihkan ke database terpisah. Persisted login dan user sessions dibersihkan sebelum Keycloak hasil restore mulai. Browser berhasil masuk menggunakan password dan TOTP sebelum backup, dengan subject yang sama dan token yang lolos verifikasi tanda tangan. |
| Security | Gitleaks dan Semgrep Identity selesai dengan 0 temuan. Audit npm/pnpm dan Trivy filesystem seluruh produk bersih pada HIGH/CRITICAL setelah patch `cross-spawn` dan `effect`, termasuk operator Cash. Scan image Keycloak penuh terblokir karena ukuran database advisory Java dibanding ruang disk runner. |
| Resource | Sampel proses Keycloak native 580 MiB RSS dan 5,5% CPU rata-rata proses, tanpa pengukuran beban puncak. Parent PostgreSQL lokal 11 MiB RSS dan shared-buffer checkpointer 84 MiB RSS. Proses PostgreSQL melayani beberapa database sintetis, sehingga angka tersebut tidak dipakai sebagai anggaran VPS. |

Runner juga menjalankan 15 tes klasifikasi perubahan dan 18 tes kontrak Makefile. GitHub Actions tetap manual-only.

## Menjalankan suite browser

Dari `apps/identity/portal`, instal dependensi dengan `npm ci`. Gunakan Chromium dengan CA staging yang dipercaya di profil browser. Jangan gunakan browser atau DNS produksi. Suite Keycloak mengakses IdP melalui loopback, memerlukan `IDENTITY_TEST_ONLY=disposable`, `IDENTITY_TEST_PORT`, `IDENTITY_TEST_CA`, `IDENTITY_TEST_CHROMIUM`, `IDENTITY_TEST_OPERATOR`, dan `IDENTITY_TEST_OPERATOR_PASSWORD_FILE`. Jalankan `npm run test:integration`.

Suite `npm run test:products` memerlukan proxy TLS loopback lewat `IDENTITY_TEST_PROXY_PORT`, keempat produk dengan binding terverifikasi, dan fixture privat mode 0600 dari `IDENTITY_TEST_PRODUCT_FIXTURE`. Fixture memuat `admin` dengan `username`, `password`, dan `totp` base32, serta `bookingOwner` dengan `username` dan `password`. Pertahankan target logout backchannel di lingkungan disposable. Gunakan `IDENTITY_TEST_ONLY=disposable` dan `IDENTITY_TEST_CHROMIUM` untuk suite ini.

## Keputusan rilis

**NO-GO produksi.** Gate [acceptance](acceptance.md) tetap berlaku. Image runtime/migrasi seluruh produk, scan image penuh, NPM dan batas ingress/ACL, uji outage serta revocation untuk role removal, disable, reset, dan rollback operasional belum memiliki bukti rilis lengkap. Verifikasi cutover yang durabel sebelum mengizinkan rollback produk. Jangan mengaktifkan kembali password admin lokal melalui rollback atau perubahan konfigurasi.

Gunakan [runbook Identity](../README.md) untuk urutan operasi yang aman, backup, restore dan batas update/rollback.

## Integrated staging runner

`make sso-staging PRODUCT=identity` on a prepared disposable VM supersedes the manual client and binding operations for the four-product browser fixture. See [all-products-sso.md](all-products-sso.md). Its updated fixture additionally requires localAdmins, cashCustomer, orderOwner and weddingCustomer. The previous evidence above predates this runner and must not be interpreted as a successful run of the new code. Production remains NO-GO until the final revision passes the mandatory acceptance gates.
