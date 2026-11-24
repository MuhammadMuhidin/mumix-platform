# Aset foto undangan DEMO — pasangan Indonesia berhijab

## Target aset

Enam tema: Botanical, Nocturne, Velvet Rose, Puspa Jawa, Ivory Studio, dan Azura. **Semua mempelai wanita wajib berhijab pada setiap foto yang menampilkannya.** Satu pasangan Indonesia yang konsisten per tema; pasangan berbeda antartema. Semua adegan harus berbeda, bukan variasi crop foto yang sama.

| Peran | Nama berkas |
| --- | --- |
| Sampul demo dan Collections | `demo-id-2026-{theme}-cover.webp` |
| Profil wanita | `demo-id-2026-{theme}-bride.webp` |
| Profil pria | `demo-id-2026-{theme}-groom.webp` |
| Galeri pertama | `demo-id-2026-{theme}-gallery.webp` |
| Lima galeri tambahan | `demo-id-2026-{theme}-gallery-02.webp` sampai `gallery-06.webp` |

Total target: 54 WebP, sembilan foto per tema, enam foto galeri yang berbeda dari foto profil maupun sampul.

## Implementasi

- Sumber URL media tetap `ThemePresentation.demoMedia`; daftar foto berasal dari `ThemePresentation.demoContent.media`.
- Migrasi baru `20261124120000_expand_demo_photo_gallery` menambah lima ID foto galeri pada enam tema, mempertahankan ID/URL yang sudah ada.
- Sampul Collections tetap memakai nama berkas sampul demo yang sama.
- Renderer DEMO mengecualikan dua foto profil dari galeri; LIVE mempertahankan urutan media pelanggan. Total referensi media DEMO menjadi delapan (dua profil dan enam galeri), di bawah batas sebelas.
- Tidak mengubah undangan LIVE, unggahan pelanggan, atau migrasi historis.

## Review dan instalasi

Dari root repository:

```sh
node scripts/demo-photo-review.mjs preview /path/to/new-webp-assets
# Hanya setelah review visual dan kualitas seluruh foto:
node scripts/demo-photo-review.mjs install /path/to/new-webp-assets --visually-reviewed
node scripts/demo-photo-review.mjs check
```

Preview menampilkan seluruh foto per tema. Periksa wajah, hijab, pakaian, pose, ketajaman, dan konsistensi karakter; pastikan gambar tidak berisi batas kolase atau teks. Install memvalidasi format dan hash unik seluruh file sebelum menyalin aset ke `public/storefront`. Check mengikat catatan review manual pada hash file yang terpasang. Hash tidak membuktikan konsistensi visual.

Unit test memeriksa 54 aset unik dan pemetaan migrasi. Playwright memeriksa enam foto galeri per tema, dua profil, sampul, URL unik, dan kecocokan sampul Collections.

## Status

Branch draft ini sudah berisi 54 aset WebP kandidat (24 berkas lama diganti, 30 berkas baru ditambahkan), dengan Git blob SHA yang diverifikasi. Seluruh perempuan yang terlihat pada gambar hasil generasi mengenakan hijab. Botanical memakai lembar galeri 3×2 beresolusi sekitar 508×508 px per foto. Sejumlah foto pada lima tema lain dipotong dari overview beresolusi thumbnail; perlu dibuat ulang pada resolusi yang layak produksi. Kesamaan wajah, busana antarsumber, dan kualitas tampilan belum sepenuhnya terverifikasi. Catatan review manual belum dibuat. **Jangan merge** sebelum penggantian foto beresolusi rendah, review visual, dan gate relevan lulus. Foto adalah ilustrasi AI, bukan foto pelanggan sungguhan.
