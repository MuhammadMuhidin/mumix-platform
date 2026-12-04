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
