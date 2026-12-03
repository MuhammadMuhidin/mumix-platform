# Sampul DEMO Minangkabau

Minangkala dan Singgasana Minang masing-masing memakai satu WebP asli berukuran 1024 × 1536. Gambar dibuat khusus untuk sampul DEMO dengan pasangan yang berbeda. Collections memakai URL berversi yang sama dengan sampul dari `ThemePresentation.demoMedia`. Pemetaan migrasi hanya menyentuh entri sampul kedua tema.

Singgasana menempatkan teks dan tombol di bawah area wajah. Ornamen sampul berada di tepi, sementara sambutan dan doa memakai satu bagian pembuka. Undangan pelanggan yang belum memiliki foto memakai artwork fallback tema.

## Verifikasi dan aktivasi

Di stack pengujian terisolasi yang sudah dimigrasi, aktifkan kedua tema lewat fixture order. Dari `apps/wedding`, jalankan:

```sh
E2E_MINANGKALA_VISUAL=1 E2E_SINGGASANA_VISUAL=1 E2E_RESPONSIVE_SCREENSHOTS=1 \
  pnpm --dir tests/e2e test minang-cover.spec.ts minangkala-motion.spec.ts singgasana-minang-motion.spec.ts
```

Tinjau tangkapan layar sampul dan kartu Collections. Kedua tema tetap mengikuti gate aktivasi masing-masing. Potret dan galeri masih memerlukan set eksklusif dengan pasangan yang konsisten sebelum aktivasi.
