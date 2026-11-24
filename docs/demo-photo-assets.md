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

Total target: 54 WebP, sembilan foto per tema, enam foto galeri yang berbeda dari foto profil maupun sampul. Setiap foto harus berasal dari generasi tunggal beresolusi asli minimal 1536 piksel pada sisi terpanjang dan 900 piksel pada sisi terpendek (termasuk 1024×1536, 1536×1024, atau rasio lanskap HD sebanding), bukan hasil potong thumbnail/kolase atau upscale. Sampul wajib memperlihatkan kedua mempelai dan hijab wanita dengan jelas. Profil bride/groom hanya memuat mempelai yang sesuai.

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

PR #90 telah masuk main dengan 54 aset kandidat, termasuk gambar resolusi rendah. Branch ini menambahkan persyaratan HD pada skrip instalasi/review dan Playwright. Penggantian seluruh aset belum selesai. Jangan buka PR sebelum 54 foto baru lolos resolusi, review visual (hijab, konsistensi pasangan, peran, ketajaman dan pose unik), serta gate relevan. Validasi ukuran piksel tidak mendeteksi upscale atau membuktikan konsistensi wajah; review sumber dan visual tetap wajib.

### Progres branch HD (belum siap merge)

46 dari 54 slot kini berisi aset kandidat HD (16 sebelumnya dan 30 tambahan), termasuk keenam sampul dengan mempelai wanita berhijab. Delapan slot masih menggunakan aset lama: profil pria Nocturne, Velvet Rose, Puspa Jawa, Ivory Studio, serta profil wanita, profil pria, galeri 04 dan 06 Azura. Belum ada persetujuan akhir konsistensi wajah dan pose seluruh tema. Jangan buka PR atau merge sebelum delapan slot diganti, pemeriksaan visual menyeluruh selesai, dan gate verifikasi lulus.
