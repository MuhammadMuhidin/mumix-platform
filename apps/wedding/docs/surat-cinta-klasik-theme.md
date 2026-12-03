# Surat Cinta Klasik

Surat Cinta Klasik (`surat-cinta-klasik`, MX-010) memakai kategori **Klasik** dan renderer tersendiri untuk DEMO, REVIEW, dan LIVE. Sampul memakai foto berbingkai lengkung dengan tekstur kertas gading. Foto demo berupa ilustrasi fotografis sintetis yang disimpan sebagai WebP lokal. Undangan pelanggan memakai foto pesanannya atau ilustrasi botani tema ketika foto sampul tidak tersedia.

Migrasi `ThemePresentation` memasukkan data contoh, metadata, dan harga awal Rp75.000 dengan harga coret Rp149.000. Admin dapat menyesuaikan harga di **Data Tema**. Migrasi `ThemeAvailability` mendaftarkan tema dalam status nonaktif.

Untuk verifikasi visual, aktifkan tema pada stack pengujian terpisah yang sudah dimigrasi, lalu jalankan dari `apps/wedding`:

```sh
E2E_SURAT_CINTA_KLASIK_VISUAL=1 E2E_RESPONSIVE_SCREENSHOTS=1 \
  pnpm --dir tests/e2e test theme-responsive.spec.ts --grep 'surat-cinta-klasik|Surat Cinta Klasik'
```

Untuk menahan peluncuran, biarkan tema nonaktif. Setelah aktivasi, aturan Admin yang sama berlaku jika tema sudah memiliki pesanan Draf atau LIVE.

## Media demo

Album demo memuat sampul asli, dua potret mempelai dan enam foto galeri (satu foto asli serta lima komposisi crop editorial dari foto sampul/galeri asli). Potret juga diambil dari foto sampul, bukan dari pasangan lain. SVG lokal menyematkan WebP sumber agar crop tetap dapat ditampilkan sebagai gambar mandiri, termasuk pada lightbox. Ini bukan enam pemotretan independen atau aset HD baru. Video menggunakan video demo bersama yang sudah digunakan tema lain. Migrasi baru hanya memperbarui `ThemePresentation` untuk Surat Cinta Klasik; data undangan pelanggan tetap utuh.

Uji album di stack pengujian dengan tema aktif: `E2E_SURAT_CINTA_KLASIK_VISUAL=1 pnpm --dir tests/e2e test surat-cinta-klasik-demo-media.spec.ts`.

### Penggantian potret HD

Migrasi HD mengalihkan dua ID potret ke WebP lokal versi baru tanpa mengganti sampul atau galeri. Aset `surat-cinta-klasik-bride.webp` dan `surat-cinta-klasik-groom.webp` berukuran 1024 × 1536. Keduanya berasal dari panel foto sintetis baru (sumber 766 × 1024) yang disesuaikan ukurannya, bukan pembesaran crop sampul lama. Resolusi file bukan resolusi asli generasi. Tinjau konsistensi visual dengan sampul serta ketajaman pada browser sebelum rilis. Vitest memeriksa format dan dimensi file serta perbedaan payload; Playwright memeriksa tampilan mobile dan desktop dengan tema aktif.
