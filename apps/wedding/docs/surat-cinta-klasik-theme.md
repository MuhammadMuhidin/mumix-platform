# Surat Cinta Klasik

Surat Cinta Klasik (`surat-cinta-klasik`, MX-010) memakai kategori **Klasik** dan renderer tersendiri untuk DEMO, REVIEW, dan LIVE. Sampul memakai foto berbingkai lengkung dengan tekstur kertas gading. Foto demo berupa ilustrasi fotografis sintetis yang disimpan sebagai WebP lokal. Undangan pelanggan memakai foto pesanannya atau ilustrasi botani tema ketika foto sampul tidak tersedia.

Migrasi `ThemePresentation` memasukkan data contoh, metadata, dan harga awal Rp75.000 dengan harga coret Rp149.000. Admin dapat menyesuaikan harga di **Data Tema**. Migrasi `ThemeAvailability` mendaftarkan tema dalam status nonaktif.

Untuk verifikasi visual, aktifkan tema pada stack pengujian terpisah yang sudah dimigrasi, lalu jalankan dari `apps/wedding`:

```sh
E2E_SURAT_CINTA_KLASIK_VISUAL=1 E2E_RESPONSIVE_SCREENSHOTS=1 \
  pnpm --dir tests/e2e test theme-responsive.spec.ts --grep 'surat-cinta-klasik|Surat Cinta Klasik'
```

Untuk menahan peluncuran, biarkan tema nonaktif. Setelah aktivasi, aturan Admin yang sama berlaku jika tema sudah memiliki pesanan Draf atau LIVE.
