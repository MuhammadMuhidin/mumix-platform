# Singgasana Minang — Fully Animated Royal Heritage

Renderer independen, kategori Adat Minangkabau, palet hitam arang, marun, emas, gading dan hijau tua. Ornamen SVG asli (gonjong, ukiran, songket, pilar, medali, naskah, perbukitan) pada setiap bagian; animasi masuk per elemen, ambient berbeda, parallax progresif, reduced-motion dan pause offscreen. Kontrak LIVE, musik, navigasi, galeri HD, RSVP, ucapan dan media pelanggan tidak diubah.

## Gate aktivasi

- Migrasi mendaftarkan tema **nonaktif**. Harga usulan Rp99.000 dari Rp199.000; konfirmasi admin sebelum aktivasi.
- Pemetaan media DEMO sementara menggunakan foto Puspa Jawa untuk pengujian kontrak dan bukan aset final Minangkabau. Buat sembilan foto eksklusif satu pasangan Indonesia berhijab dengan busana Minangkabau, pose berbeda, resolusi asli sesuai docs/demo-photo-assets.md. Jangan mengaktifkan sebelum diganti melalui migrasi baru, dan samakan gambar Collections dengan cover final.
- Jalankan lint, typecheck, unit, build, migrasi PostgreSQL dan Playwright mobile/desktop termasuk buka undangan, setiap section, reduced-motion, navigasi, galeri, RSVP dan musik. Belum ada klaim visual atau CI lulus.

## Rework after mobile recording
Distinct art scenes with six or more ornament layers; separate entrance, scroll depth and continuous movement DOM wrappers. Stronger silhouettes, filled textile drapery, suntiang, lanterns, manuscripts and architectural ornaments. Mobile cover preserves both faces with contain and a separate lower text composition. New Playwright checks compare computed transforms, not just presence of CSS animation declarations. Run with E2E_SINGGASANA_VISUAL=1 on an enabled fixture; no claim that the suite has run.
