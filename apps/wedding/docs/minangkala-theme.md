# Minangkala — renderer dan verifikasi

Renderer: `services/web-frontend/src/themes/minangkala/index.tsx`. Tema menggabungkan `MinangkalaMotion`, `MinangkalaAtmosphere`, motion CSS, ornamen Minangkabau, opening bersama, chapter navigation dan section opsional mengikuti data.

Pertahankan ornamen asli, entrance per elemen, gerak ambient, reduced-motion dan kontrak cover, galeri, RSVP/guestbook bersama. Jangan gunakan aset atau source kompetitor. Ketersediaan dan harga tema berasal dari database; jangan menyimpulkan status LIVE dari keberadaan renderer.

Sebelum aktivasi, review aset pasangan Indonesia berhijab yang khusus untuk tema, harga dan data presentasi. Jalankan frontend lint/typecheck/unit/build, validasi migrasi dan `tests/e2e/minangkala-motion.spec.ts` pada stack fixture dengan tema aktif. Gunakan `E2E_MINANGKALA_VISUAL=1` dan `E2E_RESPONSIVE_SCREENSHOTS=1`, periksa mobile/desktop serta reduced motion. Tidak ada klaim verifikasi visual pada revisi ini.
