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
