# Aset foto undangan DEMO — pasangan Indonesia

## Cakupan

Enam tema (Botanical, Nocturne, Velvet Rose, Puspa Jawa, Ivory Studio, Azura) memakai aset foto WebP lokal yang dibuat dari gambar contoh hasil generasi AI. Setiap tema memiliki empat berkas berbeda:

| Peran | Nama berkas |
| --- | --- |
| Sampul undangan dan pratinjau ponsel Collections | `demo-id-2026-{theme}-cover.webp` |
| Potret wanita pada bagian Mempelai | `demo-id-2026-{theme}-bride.webp` |
| Potret pria pada bagian Mempelai | `demo-id-2026-{theme}-groom.webp` |
| Foto galeri, bukan foto yang dipakai pada bagian Mempelai | `demo-id-2026-{theme}-gallery.webp` |

Total 24 berkas, 24 hash SHA-256 berbeda. Tidak ada pengulangan foto sebagai *file* dalam satu undangan demo maupun antar-tema. Potret mempelai hanya tampil di bagian Mempelai, bukan diulang sebagai item galeri.

## Sumber dan batasan

Seluruh aset dibuat dari materi foto ilustratif hasil generasi AI pada percakapan pengembangan produk (23 November 2026), bukan foto asli pelanggan. Tema Botanical memakai empat adegan berbeda dari satu rangkaian pasangan yang konsisten. Untuk lima tema lain, gambar berasal dari beberapa generasi foto bertema yang berbeda; karena itu **kesamaan identitas wajah secara sempurna antar-adegan belum dijamin**. Pemeriksaan ini memerlukan review visual sebelum merge. Jangan mendeskripsikan aset contoh ini sebagai foto dokumentasi pernikahan sungguhan.

## Implementasi

- URL foto dikelola oleh `ThemePresentation.demoMedia`, diperbarui melalui migrasi `20261123210000_indonesian_demo_photo_assets` pada service undangan.
- ID media profil dan galeri yang sudah tersimpan dipertahankan. ID foto sampul yang hanya dipakai DEMO adalah `606f8c13-26ae-4c23-8f08-48b4878b97cc`.
- Sampul foto ditampilkan hanya jika `demoMedia` tersedia. **LIVE dan foto unggahan pelanggan tidak berubah.**
- Di DEMO, potret profil tidak dirender ulang di galeri. LIVE mempertahankan urutan media yang dimasukkan pelanggan.
- Collections memakai gambar sampul yang sama melalui variabel CSS tiap tema.
- Sesudah deploy, pastikan migrasi database undangan berjalan; merge kode saja tidak otomatis memperbarui nilai `demoMedia` lama di database produksi.

## Verifikasi

`services/web-frontend/src/themes/demo-photo-assets.test.ts` memeriksa format WebP, duplikasi hash, dan pemetaan aset per tema. `tests/e2e/demo-photo-assets.spec.ts` mengecek gambar sampul, dua profil, dan galeri setelah tombol **Buka Undangan**, serta sampul yang sama dalam Collections.

**Belum mengklaim CI atau inspeksi browser produksi lulus** hingga pengujian dijalankan.

## Standar konsistensi karakter dan proses penggantian

Satu tema harus menggunakan satu pasangan Indonesia yang konsisten pada sampul, profil mempelai, dan galeri. Pose serta komposisi harus berbeda; jangan menyalin atau memotong foto yang sama untuk mengisi peran lain. Setiap tema memiliki pasangan berbeda. Untuk aset pengganti, tetapkan:

| Tema | Penampilan mempelai wanita |
| --- | --- |
| Botanical | Berhijab |
| Nocturne | Berhijab |
| Velvet Rose | Tanpa hijab |
| Puspa Jawa | Tanpa hijab |
| Ivory Studio | Berhijab |
| Azura | Tanpa hijab |

Buat empat foto dari referensi pasangan yang sama per tema. Periksa wajah, rambut/hijab, dan penampilan pada setiap adegan; jangan memakai hash sebagai bukti bahwa karakter konsisten.

Dari root repository, gunakan alat review lokal (Node.js, tanpa dependensi):

```sh
node scripts/demo-photo-review.mjs preview
node scripts/demo-photo-review.mjs preview /path/to/new-webp-assets
# Hanya setelah seluruh 24 gambar diperiksa secara visual:
node scripts/demo-photo-review.mjs install /path/to/new-webp-assets --visually-reviewed
node scripts/demo-photo-review.mjs check
```

Preview menampilkan enam baris tema dan empat foto per baris dalam HTML lokal. Install memvalidasi seluruh 24 WebP dan hash unik sebelum mengganti file; nama URL dan mapping database tetap. Check mengikat catatan pemeriksaan manual pada hash berkas yang benar-benar terpasang. Catatan hash bukan pemeriksaan wajah otomatis. Jika satu aset berubah, lakukan review ulang sebelum merge.

**Status saat ini:** alat review tersedia, tetapi foto pengganti belum terpasang dan pemeriksaan visual belum selesai. Jangan merge PR penggantian sebelum foto yang benar tersedia, pemeriksaan visual selesai, dan gate yang relevan lulus. Tidak ada perubahan LIVE, migrasi, maupun foto pelanggan.
