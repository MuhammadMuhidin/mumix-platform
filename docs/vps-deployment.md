# Deployment VPS

**Prasyarat:** Git, GNU Make, Docker + Compose v2, Python 3, `flock` (util-linux), domain HTTPS dan reverse proxy di network Docker `proxy`.

## Instalasi pertama

1. Clone repo, jalankan `make deploy`. Jika `.env` belum ada, skrip menyalin `.env.example` secara privat lalu berhenti.
2. Isi seluruh kredensial PostgreSQL/MinIO, token berbeda (≥32 karakter) untuk `ORDER_STATUS_SYNC_TOKEN` dan `MEDIA_DELIVERY_TOKEN`, `ADMIN_WA`, serta `ORDER_THEME_IDS`. Jangan gunakan password/token contoh.
3. Sinkronkan allowlist `ORDER_THEME_IDS` dengan `services/web-frontend/src/themes/catalog.ts`: `botanical,nocturne,velvet-rose,puspa-jawa,ivory-studio,azura`. Migrasi `ThemePresentation` di `invitation-db` wajib menyediakan label, metadata katalog/harga dan data demo untuk keenam ID tersebut.
4. Ulangi `make deploy`. Masukkan email/sandi Admin (12–128 karakter); untuk noninteraktif gunakan `ADMIN_EMAIL` dan `ADMIN_PASSWORD`. Akun Admin aktif yang sudah ada tidak direset.
5. Arahkan reverse proxy HTTPS ke `http://web-frontend:3000` melalui network `proxy`. Panel Admin: `/admin`.

## Update dan tema baru

`make update` melakukan `git pull --ff-only`, build image, menjalankan migrasi **sebelum** mengganti container, lalu menunggu healthcheck. Bila migrasi gagal, penggantian aplikasi dibatalkan. Jaga kompatibilitas migrasi dengan versi aplikasi yang masih berjalan.

Tema baru membutuhkan renderer/CSS/motion independen, ID pada registry dan `ORDER_THEME_IDS`, serta migrasi tambah-data `ThemePresentation` (termasuk metadata, seluruh label, dan demo). Jangan menanam fallback teks dalam kode. Uji `/demo/<themeId>` dan undangan `LIVE` sebelum/sesudah rilis. Untuk aturan lengkap lihat [AGENTS.md](../AGENTS.md).
