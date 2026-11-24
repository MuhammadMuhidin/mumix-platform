# Video bersama DEMO

Satu video lokal untuk Botanical, Nocturne, Velvet Rose, Puspa Jawa, Ivory Studio dan Azura. Tema tetap menggunakan renderer, Gallery dan ViewportVideo yang sama dengan LIVE. Nilai demo berasal dari `ThemePresentation.demoContent` dan `demoMedia`; LIVE tidak diubah.

Target: 15 detik, 1920×1080, 30 fps, H.264 MP4, tanpa track audio, maksimal 4 MiB. Tidak ada wajah, nama, tanggal, logo, atau watermark. Empat klip: cincin, buket, tangan mempelai (busana sopan), dan dekorasi venue. Gunakan hanya klip dengan izin penggunaan komersial yang terdokumentasi.

## Produksi aset (wajib sebelum merge)

1. Siapkan empat klip HD berlisensi, minimal 4, 4, 4 dan 4,5 detik; periksa framing landscape dan isi setiap frame. Simpan sumber, pembuat, lisensi dan bukti izin di dokumen ini. Kandidat adegan cincin: https://www.pexels.com/video/elegant-wedding-rings-in-red-velvet-box-38647468/ (MELQUIZEDEQUE ALMEIDA; lisensi https://www.pexels.com/license/). Kandidat belum dipakai atau diverifikasi secara visual.
2. Jalankan `bash scripts/build-demo-wedding-video.sh rings.mp4 bouquet.mp4 hands.mp4 venue.mp4` dengan FFmpeg dan ffprobe terpasang.
3. Review keseluruhan hasil, lalu commit `services/web-frontend/public/storefront/demo-wedding.mp4`. Tidak ada unduhan eksternal pada build atau runtime.
4. Jalankan gate AGENTS.md untuk invitation-service/web-frontend dan Playwright pada stack termigrasi. Jangan merge PR sebelum aset ada dan lulus pengujian.

Tema baru harus merujuk aset yang sama melalui migrasi presentasi. Ubah versi URL bila isi aset berubah. Jangan menggunakan file fixture sebagai pengganti video.
