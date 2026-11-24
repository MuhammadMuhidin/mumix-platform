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
node scripts/demo-photo-review.mjs validate /path/to/new-webp-assets
node scripts/demo-photo-review.mjs preview /path/to/new-webp-assets
# Hanya setelah review visual dan kualitas seluruh foto:
node scripts/demo-photo-review.mjs install /path/to/new-webp-assets --visually-reviewed
node scripts/demo-photo-review.mjs check
```

Preview menampilkan seluruh foto per tema. Periksa wajah, hijab, pakaian, pose, ketajaman, dan konsistensi karakter; pastikan gambar tidak berisi batas kolase atau teks. Install memvalidasi format dan hash unik seluruh file sebelum menyalin aset ke `public/storefront`. Check mengikat catatan review manual pada hash file yang terpasang. Hash tidak membuktikan konsistensi visual.

Unit test memeriksa 54 aset unik dan pemetaan migrasi. Playwright memeriksa enam foto galeri per tema, dua profil, sampul, URL unik, dan kecocokan sampul Collections.

## Status penggantian aset HD

Seluruh 54 berkas demo lama telah diganti dengan 54 foto hasil generasi individual: 6 sampul, 12 profil, dan 36 galeri. Semua perempuan yang terlihat dalam lembar review memakai hijab; tiap berkas asli beresolusi HD dan tidak diambil dari kolase atau thumbnail yang diperbesar. Seluruh WebP berhasil didekode secara lokal, memiliki hash berbeda, dan memenuhi sisi panjang minimal 1536 px serta sisi pendek minimal 900 px. Lembar review menunjukkan variasi pose dan framing, meski beberapa pose, busana, dan wajah hasil AI masih serupa; konsistensi identitas wajah dan perbedaan pasangan antartema tidak dapat dijamin hanya dengan pemeriksaan hash atau ukuran. Catatan persetujuan review manual tidak dibuat otomatis. CI dan pemeriksaan tampilan pada stack deployment harus lulus sebelum merge. Tidak ada perubahan skema, URL media, atau konten LIVE.

## Sampul tunggal dan popup galeri

Aset cover HD yang sudah direview tidak digenerasi ulang. Migrasi baru menambahkan `?v=hd-hijab-101` pada enam URL sampul DEMO, selaras dengan stylesheet Collections dan Landing, untuk menghindari cache URL sebelumnya. Saat cover tersedia, background foto stok lama dinonaktifkan; fallback tanpa cover tetap seperti sebelumnya. Popup galeri DEMO/LIVE memakai area berukuran tetap relatif viewport dan `object-fit: contain`, mempertahankan proporsi asli tanpa crop. Foto portrait dan landscape dapat memiliki ruang kosong berbeda, tetapi panel dan kontrol tidak bergeser. Pengujian browser memeriksa semua foto galeri pada mobile dan desktop.

## Ketajaman galeri

Migrasi `20261124170000_version_demo_gallery_assets` memberi versi URL pada 36 foto galeri bawaan DEMO agar browser meminta aset HD terbaru. Foto dan URL media pelanggan tidak diubah. Grid tetap lazy-loaded dan popup memakai sumber HD yang sama dengan `object-fit: scale-down` agar tidak memperbesar foto kecil melebihi ukuran intrinsik. Efek pada permukaan foto dinonaktifkan; ornamen ambient dan bayangan bingkai tetap tersedia. Regression test mencakup enam tema pada mobile/desktop dengan motion normal dan reduced motion. Resolusi HD tidak membuktikan ketajaman visual; verifikasi browser deployment tetap diperlukan.

## Ketajaman profil mempelai

Migrasi `20261124180000_version_demo_portrait_assets` memberi versi baru pada 12 URL foto mempelai DEMO. Aset HD tetap sama; foto pelanggan LIVE dan sampul/galeri tidak diubah. Nocturne menghapus grayscale pada foto serta blur/scale pada animasi artikel mempelai, mempertahankan fade-in dan bingkai emas. Playwright memeriksa sumber URL, dimensi asli dan CSS pada kedua foto Nocturne di mobile/desktop dengan motion normal.
