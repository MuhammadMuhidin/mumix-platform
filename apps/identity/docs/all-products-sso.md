# Integrasi SSO empat produk (staging)

Kode callback, verifikasi role/MFA, dan binding sudah tersedia di Booking, Cash, Order, Wedding. Jalur ini menyatukan diagnostik dan persiapan client, bukan cutover produksi.

## Diagnostik seluruh produk
Pada lingkungan staging terisolasi yang telah menutup rute admin publik:

```sh
python3 apps/identity/infra/preflight.py --tls --products --staging-approval isolated
```

User-Agent diagnostik eksplisit; request normal harus HTTP 200 dan issuer/JWKS valid. Header yang dimanipulasi boleh ditolak 400/403, atau diterima dengan issuer dan URL yang tetap benar. Rute admin/master/management tetap harus ditolak. Uji egress menggunakan booking-frontend, cash-frontend, order-frontend dan wedding-core (bukan frontend Wedding yang tidak memegang secret).

## Persiapan client
Hanya pada VM disposable, dengan Keycloak yang telah mengimpor realm dan endpoint admin HTTPS loopback bersertifikat CA staging. Perintah berikut membaca empat client disabled, memeriksa callback, PKCE, role scope, mapper dan secret unik, kemudian menghasilkan konfigurasi privat per produk dengan flag 0. Tidak mengubah .env aktif, tidak mengaktifkan client, tidak melakukan binding.

```sh
IDENTITY_TEST_ONLY=disposable python3 apps/identity/infra/staging_clients.py \
  --origin https://127.0.0.1:8443 --ca /private/staging-ca.pem \
  --output /private/new-sso-bundle
```

Token operator dimasukkan secara tersembunyi; jangan salin bundle atau token ke GitHub/chat. Sesuaikan port dan CA dengan fixture staging. Client yang sudah drift atau enabled ditolak. Terapkan konfigurasi ke fixture staging melalui operator yang telah direview; pastikan secret/state key sama dengan bundle. Jangan menimpa .env yang berisi secret lain.

## Gate sebelum cutover

1. Siapkan empat database sintetis dan migrasi SSO; aktifkan client/flag hanya di staging. Verifikasi subject dari token bertanda tangan dan MFA, kemudian gunakan binding migrator masing-masing produk (lihat docs/admin-sso.md tiap produk). Binding mencabut sesi lokal, jadi tidak boleh dilakukan pada admin produksi saat ini.
2. Jalankan suite Keycloak dan browser produk yang sudah ada sesuai verification.md; satu MFA, empat dashboard, role denial, global logout, owner/customer regression. Perbaiki kegagalan, jangan longgarkan pemeriksaan.
3. Lengkapi acceptance.md termasuk image scan, ingress privat/publik, restore MFA, revocation dan recovery. Production tetap NO-GO; persetujuan cutover dan pilot Booking terpisah.

Operator integrasi staging sekarang tersedia (bagian berikut). Runtime tetap perlu dibuktikan pada fixture disposable; tidak ada data produksi yang disentuh.

## Kontrak UX dan sesi

- Portal Identity adalah pintu masuk admin; link ke dashboard terlindungi masing-masing agar sesi admin aktif tidak dipaksa login ulang. Tidak ada CTA admin SSO pada login pelanggan Booking/Cash/Order; Wedding mempertahankan dua URL historis dan halaman admin SSO terpisah. Saat flag 0, login lokal existing untuk akun belum bound tetap tersedia.
- Cookie admin SSO tetap host-only, terpisah dari cookie lokal pelanggan/staf. Booking area=admin memilih cookie admin; Order dan Cash menggunakan guard admin; Wedding menggunakan role ADMIN. Jangan mengambil cookie admin berdasarkan keberadaan cookie semata pada halaman pelanggan.
- Menu akun admin memiliki link kembali ke portal. Penggantian kata sandi admin SSO menggunakan account console Identity; pelanggan tetap memakai form lokal termasuk perubahan wajib pertama. Logout admin global menggunakan endpoint dan redirect URI yang telah diregistrasi (Booking/Cash/Order /login, Wedding /admin/login). Logout pelanggan tidak memanggil logout IdP.
- Portal adalah client kelima yang juga masih disabled. Sebelum cutover, siapkan secret dan state key portal, jalankan docker-compose.portal.yml melalui operator yang direview, dan tambahkan route /portal pada ingress; jangan menjanjikan portal sudah aktif.
- Bukti wajib: suite browser dengan login pelanggan keempat produk, admin dari portal, cookie coexistence, expiry/renewal, semua logout dan pemulihan. Suite yang diperbarui menambah pemeriksaan halaman login dan entry dashboard; gate runtime belum lulus.

## Aktivasi dan acceptance terintegrasi

Gunakan satu VM/host disposable, bukan VPS pelanggan. Prasyarat: keempat produk dan Identity sudah dideploy pada checkout yang sama, flag admin SSO 0 dan lima client disabled, data sintetis, CA staging dipercaya Chromium dan container, resolver privat untuk hostname tetap, proxy TLS loopback terpisah untuk admin dan publik (termasuk route portal melalui infra/nginx-staging-portal.conf). Operator tidak membuat VM/DNS/NPM otomatis. Tidak boleh ada ingress publik atau koneksi ke database produksi. Fixture privat 0600 berisi admin Identity (username, password, totp base32; MFA/recovery code sudah terdaftar), localAdmins (booking/order username, cash/wedding email), bookingOwner/orderOwner (username/password) dan cashCustomer/weddingCustomer (email/password). Semua akun harus berawalan identity-test- dan email menggunakan @example.invalid, pelanggan telah selesai onboarding/password pertama. Gunakan kredensial sintetis saja.

Isi path/port sesuai fixture melalui IDENTITY_TEST_PRODUCT_FIXTURE, IDENTITY_TEST_CA, IDENTITY_TEST_CHROMIUM, IDENTITY_TEST_PORT (listener admin loopback), IDENTITY_TEST_PROXY_PORT (listener publik loopback). Jalankan:

```sh
IDENTITY_TEST_ONLY=disposable make sso-staging PRODUCT=identity
```

Operasi memvalidasi TLS/ingress/DNS dan release, meminta token operator privat, mengonfigurasi lima confidential clients dengan secret independen, menjalankan portal, membuktikan signed subject + MFA sebelum binding, memperbarui hanya tiga setting SSO per aplikasi, merekonsiliasi container dengan operator canonical, binding via migrator dan menjalankan browser end-to-end. Journal privat mengikat revision dan subject. Sebelum binding, kegagalan mengembalikan flag/config dan menonaktifkan client; setelah binding, jangan matikan SSO atau menghapus binding: ulangi perintah yang sama dengan fixture, checkout dan journal yang sama. Tidak ada migrasi destruktif/restore produksi otomatis. Journal dan backup config berisi secret fixture dan wajib tetap privat. Setelah staging dibuang, hapus seluruh fixture sesuai proses penghapusan VM.

Gate ini menambahkan bukti browser portal, empat dashboard admin, MFA, empat sesi pelanggan dan global logout. Gate acceptance.md lain (revocation/role removal, outage, restore, image scan, kapasitas dan persetujuan produksi) tetap wajib. Jangan menjalankan pada VPS production. Belum ada hasil uji Docker/browser untuk perubahan ini sampai runner benar-benar menjalankannya.
