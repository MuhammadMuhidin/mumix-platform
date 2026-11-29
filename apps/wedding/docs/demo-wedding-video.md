# Video bersama DEMO

Satu video lokal untuk Botanical, Nocturne, Velvet Rose, Puspa Jawa, Ivory Studio dan Azura. Renderer Gallery dan ViewportVideo tetap sama dengan LIVE; nilai DEMO melalui ThemePresentation, tanpa perubahan media pelanggan.

Target: 15 detik, 1920×1080, 30 FPS, H.264 MP4, tanpa audio, maksimal 4 MiB. Tanpa wajah, nama, tanggal, logo atau watermark.

## Referensi sumber dan atribusi

Empat sumber Pexels, berlisensi penggunaan komersial: https://www.pexels.com/license/ (dicek 24 November 2026). Metadata halaman menyatakan semua sumber berikut 1920×1080 dan berdurasi cukup. Pemeriksaan visual seluruh frame tetap wajib sebelum merge.

| Adegan | Kreator | Sumber |
|---|---|---|
| Cincin | MELQUIZEDEQUE ALMEIDA | https://www.pexels.com/video/elegant-wedding-rings-in-red-velvet-box-38647468/ |
| Buket | Sini Ko | https://www.pexels.com/video/elegant-bridal-bouquet-with-white-roses-30081239/ |
| Tangan | Генрих Стурки | https://www.pexels.com/video/close-up-on-hands-of-wedding-couple-10888027/ |
| Dekorasi | Agung Pandit Wiguna | https://www.pexels.com/video/elegant-table-setting-with-floral-centerpiece-30220214/ |

## Memperbarui aset

Jalankan dari `apps/wedding` dengan curl, FFmpeg dan ffprobe:

```sh
bash scripts/build-demo-wedding-video.sh --download
```

Alternatif offline: masukkan empat klip yang sudah diunduh sebagai argumen, urutan cincin, buket, tangan, dekorasi. Script menghasilkan `services/web-frontend/public/storefront/demo-wedding.mp4` secara atomik setelah validasi durasi, ukuran, resolusi, codec, frame rate dan ketiadaan audio. Review visual keseluruhan video sebelum commit. Tidak ada unduhan eksternal pada build ataupun runtime. Jalankan seluruh gate AGENTS.md dan Playwright sebelum merge. Tidak boleh menggunakan fixture pengujian sebagai aset demo.

Tema baru harus memakai URL bersama melalui migrasi presentasi. Ubah versi URL apabila isi aset berubah.

Aset lokal `services/web-frontend/public/storefront/demo-wedding.mp4` tersedia pada tree saat ini. Keberadaan file bukan bukti provenance, pemeriksaan frame atau kelulusan gate; verifikasi sebelum mengganti atau mengaktifkan aset.
