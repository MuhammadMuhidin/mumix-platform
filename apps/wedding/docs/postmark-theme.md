# Postmark — renderer dan verifikasi

Referensi desain: [Figma](https://www.figma.com/design/uV0Jwcm2QpqpGgN7zU3TgU?node-id=1-2), [Canva](https://canva.link/vyx5t6sygi7ti3t).

Renderer: `services/web-frontend/src/themes/postmark/index.tsx`. Visual surat vintage dengan `PostalArtwork`, `PostmarkAtmosphere`, CSS motion dan komponen opening, navigasi, section serta galeri bersama. Pertahankan foto sampul, kontrak bisnis dan data dari presentasi tema. Tidak ada klaim status aktivasi atau harga dari source saja.

Sebelum aktivasi, pastikan aset khusus pasangan Indonesia berhijab HD, bukan placeholder tema lain. Review harga dan data presentasi. Jalankan lint/typecheck/unit/build, validasi migrasi kedua database, `tests/e2e/postmark-visual.spec.ts` dan tes cover pada stack fixture dengan tema aktif. Gunakan `E2E_RESPONSIVE_SCREENSHOTS=1` dan periksa mobile/desktop, reduced motion, fokus, fixed desktop photo, optional section dan galeri.
