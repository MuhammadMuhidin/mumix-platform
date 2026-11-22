# Deployment VPS

**Prasyarat:** Git, GNU Make, Docker + Compose v2, Python 3, `flock` (util-linux), domain HTTPS dan reverse proxy di network Docker `proxy`.

## Instalasi pertama

1. Clone repo, jalankan `make deploy`. Jika `.env` belum ada, skrip menyalin `.env.example` secara privat lalu berhenti.
2. Isi seluruh kredensial PostgreSQL/MinIO, token berbeda (≥32 karakter) untuk `ORDER_STATUS_SYNC_TOKEN` dan `MEDIA_DELIVERY_TOKEN`, serta `ADMIN_WA`. Jangan gunakan password/token contoh.
3. Pastikan migrasi `ThemePresentation` di `invitation-db` dan `ThemeAvailability` di `order-db` telah berjalan untuk keenam ID awal. Tidak ada pengaturan ID tema di `.env`; order-service membaca ID dan status aktif langsung dari database.
4. Ulangi `make deploy`. Masukkan email/sandi Admin (12–128 karakter); untuk noninteraktif gunakan `ADMIN_EMAIL` dan `ADMIN_PASSWORD`. Akun Admin aktif yang sudah ada tidak direset.
5. Arahkan reverse proxy HTTPS ke `http://web-frontend:3000` melalui network `proxy`. Panel Admin: `/admin`.

## Update dan tema baru

`make update` melakukan `git pull --ff-only`, build image, menjalankan migrasi **sebelum** mengganti container, lalu menunggu healthcheck. Bila migrasi gagal, penggantian aplikasi dibatalkan. Jaga kompatibilitas migrasi dengan versi aplikasi yang masih berjalan.

Tema baru membutuhkan renderer/CSS/motion independen, ID pada registry frontend, migrasi tambah-data `ThemePresentation` (metadata, seluruh label, demo) di `invitation-db`, dan `ThemeAvailability` di `order-db`. Registrasi awal **nonaktif**; setelah rilis dan migrasi, verifikasi renderer, demo, serta kontrak sebelum Admin mengaktifkan tema. Keenam ID lama tetap mempertahankan status saat migrasi default baru diterapkan. Jangan menanam fallback teks dalam kode. Uji `/demo/<themeId>` dan undangan `LIVE` sebelum/sesudah rilis. Untuk aturan lengkap lihat [AGENTS.md](../AGENTS.md).
