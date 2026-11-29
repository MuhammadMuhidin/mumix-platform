# Aset foto undangan DEMO — pasangan Indonesia berhijab

## Standar aset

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
- Sampul Collections memakai aset sampul DEMO yang sama. Profil tidak diduplikasi ke galeri DEMO. Foto pelanggan LIVE tidak diubah oleh tooling aset DEMO.
- Pertahankan URL berversi saat aset berubah. Galeri dan popup harus memakai sumber HD, menjaga rasio asli serta tidak memperbesar gambar melampaui ukuran intrinsik.

## Review dan instalasi

Dari `apps/wedding`:

```sh
node scripts/demo-photo-review.mjs validate /path/to/new-webp-assets
node scripts/demo-photo-review.mjs preview /path/to/new-webp-assets
# Hanya setelah review visual dan kualitas seluruh foto:
node scripts/demo-photo-review.mjs install /path/to/new-webp-assets --visually-reviewed
node scripts/demo-photo-review.mjs check
```

Preview menampilkan seluruh foto per tema. Periksa wajah, hijab, pakaian, pose, ketajaman, dan konsistensi karakter; pastikan gambar tidak berisi batas kolase atau teks. Install memvalidasi format dan hash unik seluruh file sebelum menyalin aset ke `public/storefront`. Check mengikat catatan review manual pada hash file yang terpasang. Hash tidak membuktikan konsistensi visual.

Unit test memeriksa 54 aset unik dan pemetaan migrasi. Playwright memeriksa enam foto galeri per tema, dua profil, sampul, URL unik, dan kecocokan sampul Collections.


## Verifikasi
Periksa kualitas visual dan konsistensi pasangan pada setiap tema yang ditampilkan; hash dan ukuran bukan bukti identitas atau ketajaman. Jangan mengaktifkan tema dengan aset placeholder tanpa review. Uji tampilan mobile/desktop, popup, sampul dan galeri.
