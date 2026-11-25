# Mumix
Portal utama dan katalog aplikasi Mumix di https://www.mumix.biz.id/. Brand publik: Mumix, tanpa label Store. Wedding tersedia; Edu dan Cash berstatus Coming Soon, tidak memiliki CTA menuju aplikasi.

## Stack
Astro static output, Tailwind CSS, CSS motion dengan reduced-motion, Nginx Alpine, Docker Compose. Node hanya digunakan pada build; tidak ada backend/database/Redis pada runtime. Artwork undangan adalah ilustrasi lokal, bukan screenshot tema LIVE. Ornamen blossom berasal dari aset landing mumix-wedding.

## Deploy
Prasyarat Docker Compose v2, GNU Make, Git, NPM pada external network proxy. Jalankan make deploy; make update melakukan git pull --ff-only, build, dan recreate hanya portal. Tidak ada prune global. Batas awal CPU 0.5 dan RAM 128 MiB perlu diverifikasi dengan pengukuran host.
NPM: www.mumix.biz.id -> http://mumix-frontend:80; HTTPS ditangani NPM. Jangan expose port host. Project Compose bernama mumix melalui `name: mumix`; jangan override COMPOSE_PROJECT_NAME dengan nama lain. Alias `store-frontend` dipertahankan agar konfigurasi NPM lama tetap berfungsi.

## Cutover domain Wedding
Aktifkan dan uji wedding.mumix.biz.id -> wedding-frontend:3000 beserta sertifikat sebelum mengarahkan www ke mumix-frontend. Root www adalah portal baru; path lama yang tidak cocok dengan file portal dialihkan dengan 308 ke Wedding menggunakan path dan query yang sama. /assets/, /_astro/ dan /healthz adalah namespace portal. Verifikasi link LIVE, demo, collections dan login; sesi cookie host-only lama memerlukan login ulang. Rollback routing dengan mengembalikan NPM www ke Wedding jika diperlukan. Jangan mengubah volume Wedding atau nama Compose project wedding.

## Verifikasi
npm install; npm run build; npm test. CI membangun container, menjalankan test HTML dan menguji health serta redirect legacy. Lingkungan pembuat PR tidak memiliki akses registry npm sehingga lockfile belum dapat digenerasikan; versi dependency langsung dipatok, npm install digunakan saat lockfile belum ada. Commit package-lock.json dari instalasi terpercaya sebelum produksi untuk build yang reproducible. Setelah CI lolos, lakukan review visual di mobile 390px dan desktop 1440px, keyboard dan reduced motion.
