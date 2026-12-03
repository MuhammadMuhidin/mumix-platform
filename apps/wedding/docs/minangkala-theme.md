# Minangkala — renderer dan verifikasi

Renderer: `services/web-frontend/src/themes/minangkala/index.tsx`. Tema menggabungkan `MinangkalaMotion`, `MinangkalaAtmosphere`, motion CSS, ornamen Minangkabau, opening bersama, chapter navigation dan section opsional mengikuti data.

Pertahankan ornamen asli, entrance per elemen, gerak ambient, reduced-motion dan kontrak cover, galeri, RSVP/guestbook bersama. Jangan gunakan aset atau source kompetitor. Ketersediaan dan harga tema berasal dari database; jangan menyimpulkan status LIVE dari keberadaan renderer.

Foto demo terdiri dari sampul, dua potret mempelai, dan enam foto galeri dalam format WebP. Potret dan galeri dibuat dari referensi wajah dan busana pasangan di sampul Minangkala. URL foto berasal dari `ThemePresentation.demoMedia`. Foto undangan LIVE berasal dari media pesanan.

Sebelum aktivasi, tinjau konsistensi foto demo, harga, dan data presentasi. Jalankan lint, typecheck, unit test, dan build frontend, lalu validasi migrasi. Jalankan `tests/e2e/minangkala-photo-assets.spec.ts` dan `tests/e2e/minangkala-motion.spec.ts` pada stack fixture dengan tema aktif. Gunakan `E2E_MINANGKALA_VISUAL=1` dan `E2E_RESPONSIVE_SCREENSHOTS=1` untuk meninjau mobile, desktop, dan reduced motion.
