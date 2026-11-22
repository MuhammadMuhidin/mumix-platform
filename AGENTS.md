# AGENTS.md — Standar Engineering Wedding Invitation Store

**Sumber aturan bisnis:** baca [docs/business-process.md](docs/business-process.md) sebelum mengubah domain, skema, API, atau alur. Semua perubahan harus sesuai kode terbaru dan lolos verifikasi.

## 1. Arsitektur dan batas layanan

- **B2C, monorepo tanpa workspace bersama.** Lima aplikasi mandiri: `web-frontend` (Next.js BFF), `auth-service`, `order-service`, `invitation-service`, `media-service` (Fastify). Tiap service memiliki `package.json`, TypeScript, Dockerfile, dan skema/migrasi Prisma jika membutuhkan database. Dilarang membuat `pnpm-workspace.yaml`, Turborepo, atau paket `packages/*` yang mengikat antarservice.
- **Database per service:** `auth-db`, `order-db`, `invitation-db`, `media-db` (PostgreSQL 16+). Tidak boleh ada query atau foreign key lintas database. Komunikasi antarlayanan hanya melalui HTTP internal tervalidasi Zod atau antrean Redis/BullMQ.
- **Ingress:** hanya `web-frontend:3000` berada di jaringan eksternal Docker `proxy` (HTTPS diterminasi reverse proxy). Jaringan internal `wedding-internal` (Docker `internal: true`) menampung service, database, Redis, MinIO. Jangan ekspos port backend/database/Redis/MinIO ke host atau `proxy` dalam produksi. Browser memanggil Server Actions/route handler BFF, bukan service internal.
- **Infrastruktur:** Redis untuk sesi, rate limit, cache undangan, dan BullMQ; MinIO untuk upload dan hasil olahan. Semua container memerlukan healthcheck, `restart: unless-stopped`, shutdown `SIGTERM/SIGINT` yang rapi, `stop_grace_period: 30s`, serta volume persisten untuk database/Redis/MinIO.
- **Modul backend:** gunakan vertical slice `src/modules/<fitur>/{<fitur>.route.ts,<fitur>.usecase.ts,<fitur>.repo.ts,index.ts}`, dengan utilitas internal di `src/shared/`. Service baru harus punya database sendiri bila diperlukan, Dockerfile, healthcheck, dan modul terisolasi. Gunakan library mapan (Fastify, Prisma, Zod, ioredis/BullMQ, AWS S3 SDK, sharp/FFmpeg, Pino, argon2, Vitest, Playwright), bukan membangun ulang fungsinya.

## 2. Sumber data dan isolasi tema — wajib

- **Pengelolaan tema:** Admin mengatur harga tampil dan harga coret pada `ThemePresentation`; wajib `originalPrice > price >= 0`, divalidasi pada formulir, API, dan database. Gunakan version untuk optimistic concurrency. Status aktif/nonaktif disimpan di `order-db.ThemeAvailability`, dan penetapan order dicek atomik dalam transaksi. Tema dengan pesanan ASSIGNED/LIVE dilarang dinonaktifkan. Undangan LIVE dan data historis tidak ikut dihapus. Tema baru memerlukan registrasi pada kedua database, registry, dan allowlist.
- **Database adalah sumber nilai, tema hanya UI/UX.** `Invitation.content` menyimpan nama mempelai/orang tua, jadwal, lokasi, cerita, doa, hadiah, dan referensi media. `ThemePresentation` di `invitation-db` menyimpan seluruh label (termasuk tombol, heading, navigasi, alt/aria, tagline jika disediakan), metadata katalog/harga, dan data contoh (`demoContent`, `demoMedia`, `demoWishes`). Semua data melewati backend dan validasi Zod.
- **Tidak ada teks tambahan hardcode dalam tema:** judul, kata pengantar, slogan, nama contoh, fallback, label, string pseudo-element CSS yang bermakna, dan nilai bisnis tidak boleh disisipkan di JSX/TS/JS/CSS tema. Jangan mengarang label hanya untuk mengisi desain. Bila nilai belum tersedia, definisikan dan isi melalui database atau sembunyikan elemen tanpa menambahkan teks pengganti.
- **Isolasi total pengalaman visual:** setiap `src/themes/<themeId>/` memiliki renderer, layout/urutan bagian, cover, navigasi, tampilan galeri/RSVP/ucapan, CSS, motion, scroll, animasi, transisi, dekorasi, dan asetnya sendiri. Tema tidak boleh bergantung pada implementasi tema lain; jangan impor stylesheet semua tema dari `app/layout.tsx`.
- Registry `src/themes/index.tsx` hanya mengenali ID/kontrak dan memuat renderer terpilih dengan `import()`. Komponen presentasi fungsional (`experience-parts.tsx`, `invitation-opening.tsx`) boleh digunakan secara opsional; tema boleh membuat komposisi UI berbeda. Logika bisnis, status, publikasi, penyimpanan RSVP/ucapan, otorisasi, dan kuota tetap dikelola service bersama—jangan diduplikasi di tema.
- Tambahkan tema dengan sinkronisasi registry, `ORDER_THEME_IDS` di order-service, serta migrasi/seed baris `ThemePresentation`. Key label bersama mengikuti `src/themes/presentation.ts`; label khusus tema boleh ditambahkan ke JSON database. Bila data hilang/tidak valid, tangani sebagai error, **bukan** fallback hardcode. Yang boleh konstan di tema: nama kelas/ID anchor, parameter CSS/keyframe, bentuk grafis nonteks, dan fungsi format. Hormati aksesibilitas dan `prefers-reduced-motion`.
- Verifikasi setiap tema: tidak ada impor CSS/renderer lintas tema, teks literal yang terlihat, atau pemindahan logika bisnis ke tema; demo dan LIVE menerima data database, RSVP/ucapan tetap berfungsi.

## 3. Integritas data dan media

- `Order` dan `Invitation` menggunakan `version` untuk optimistic locking; update memerlukan `expectedVersion`, inkrement atomik, dan `409` saat konflik. Gunakan constraint unik email/slug, transaksi untuk perubahan status serta kuota, foreign key `onDelete: Restrict`, soft-delete `deletedAt` bagi pelanggan nonaktif, dan guard UI/API agar entitas aktif tidak terhapus.
- Publikasi undangan dan Manual Expire menghapus cache `inv:{slug}`; perubahan konten `LIVE` juga menginvalidasinya. Personalisasi `?to=` dan parameter tracking tidak boleh menjadi bagian cache key. Redis harus memiliki timeout singkat (target 50–100 ms) dan jalur fallback yang aman agar undangan tetap dapat dilayani dari PostgreSQL saat cache bermasalah.
- Media per order: **10 foto** JPG/PNG/WebP, masing-masing maksimal **5 MiB**; **1 video** MP4 maksimal **50 MiB**. Transaksi menghitung slot `PENDING`/`ATTACHED` sebelum URL presigned PUT diterbitkan; penggantian menjaga file lama hingga konfirmasi. `media-worker` (BullMQ) membuat WebP hingga 1920px, JPEG OG 1200×630 di bawah 300 KB, serta MP4 H.264 720p. Rekonsiliasi job dan GC membersihkan `PENDING` >24 jam, `ORPHANED` >7 hari, dan staging kedaluwarsa.

## 4. Keamanan dan kualitas

- Validasi body/query/params dengan Zod strict, autentikasi dan RBAC di setiap endpoint. Lindungi login, RSVP, dan ucapan dengan rate limit serta honeypot. Jangan membocorkan input pengguna ke HTML mentah atau memakai `dangerouslySetInnerHTML` untuk `?to=`/ucapan.
- Sesi menggunakan cookie `HttpOnly`, `Secure`, `SameSite=Lax`, bukan local/sessionStorage. Terapkan CSP, `X-Frame-Options: DENY`, `nosniff`, dan `Referrer-Policy: strict-origin-when-cross-origin`. Sediakan loading/empty/error state serta konfirmasi tindakan permanen.
- TypeScript strict; tanpa `any`, `@ts-ignore`, `@ts-expect-error`, non-null assertion tidak terverifikasi, impor rusak, atau kode mati. Gunakan `@/*` hanya di dalam service. Pino wajib menyamarkan password/hash, cookie, authorization, dan token sesi; teruskan `x-request-id`.
- Kontrak respons API: `{ success: true, data, meta? }` atau `{ success: false, error: { code, message, details? } }`.

## 5. Verifikasi dan operasi

Untuk setiap service yang terdampak jalankan `pnpm --dir services/<nama> typecheck`, `lint`, `test`, `knip`, dan `build`, tanpa error/peringatan. Untuk perubahan alur lintas layanan, jalankan Playwright `pnpm --dir tests/e2e test` terhadap stack yang sudah migrasi. Validasi `docker compose config` untuk perubahan Compose/infra. Jangan menyatakan tugas selesai jika gate yang relevan belum lulus.

Deployment memakai `make deploy` / `make update` (lihat [docs/vps-deployment.md](docs/vps-deployment.md)); migrasi memakai image di `infra/deploy/migrate.Dockerfile`. Jangan mengubah migrasi Prisma yang sudah diterapkan, memasukkan `.env` atau kredensial produksi ke Git, menjalankan `docker compose down -v`, `rm -rf` pada direktori/volume kritis, atau `DROP DATABASE/TABLE` tanpa persetujuan eksplisit.
