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

Belum ada otomatisasi perubahan runtime .env/binding/aktivasi produk: operator dan rollback antarproduk perlu validasi nyata di staging. Tidak ada data produksi yang disentuh oleh persiapan ini.

## Kontrak UX dan sesi

- Portal Identity adalah pintu masuk admin; link ke dashboard terlindungi masing-masing agar sesi admin aktif tidak dipaksa login ulang. Tidak ada CTA admin SSO pada login pelanggan Booking/Cash/Order; Wedding mempertahankan dua URL historis dan halaman admin SSO terpisah. Saat flag 0, login lokal existing untuk akun belum bound tetap tersedia.
- Cookie admin SSO tetap host-only, terpisah dari cookie lokal pelanggan/staf. Booking area=admin memilih cookie admin; Order dan Cash menggunakan guard admin; Wedding menggunakan role ADMIN. Jangan mengambil cookie admin berdasarkan keberadaan cookie semata pada halaman pelanggan.
- Menu akun admin memiliki link kembali ke portal. Penggantian kata sandi admin SSO menggunakan account console Identity; pelanggan tetap memakai form lokal termasuk perubahan wajib pertama. Logout admin global menggunakan endpoint dan redirect URI yang telah diregistrasi (Booking/Cash/Order /login, Wedding /admin/login). Logout pelanggan tidak memanggil logout IdP.
- Portal adalah client kelima yang juga masih disabled. Sebelum cutover, siapkan secret dan state key portal, jalankan docker-compose.portal.yml melalui operator yang direview, dan tambahkan route /portal pada ingress; jangan menjanjikan portal sudah aktif.
- Bukti wajib: suite browser dengan login pelanggan keempat produk, admin dari portal, cookie coexistence, expiry/renewal, semua logout dan pemulihan. Suite yang diperbarui menambah pemeriksaan halaman login dan entry dashboard; gate runtime belum lulus.
