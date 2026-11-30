# Mumix
Portal utama dan katalog aplikasi Mumix di https://www.mumix.biz.id/. Brand publik: Mumix, tanpa label Store. Wedding, Cash, Order dan Booking tersedia melalui tautan langsung ke masing-masing aplikasi.

## Stack
Astro static output, Tailwind CSS, CSS motion dengan reduced-motion, Nginx Alpine, Docker Compose. Node hanya digunakan pada build; tidak ada backend/database/Redis pada runtime. Artwork undangan adalah ilustrasi lokal, bukan screenshot tema LIVE. Ornamen blossom berasal dari aset landing mumix-wedding.

## Deploy
Prasyarat Docker Compose v2, GNU Make, Git, NPM pada external network proxy. Dari `apps/landing`, jalankan make deploy; make update melakukan git pull --ff-only, build, dan recreate hanya portal. Tidak ada prune global. Batas awal CPU 0.5 dan RAM 128 MiB perlu diverifikasi dengan pengukuran host.
NPM: www.mumix.biz.id -> http://mumix-frontend:80; HTTPS ditangani NPM. Jangan expose port host. Project Compose bernama mumix melalui `name: mumix`; jangan override COMPOSE_PROJECT_NAME dengan nama lain. Alias `store-frontend` dipertahankan agar konfigurasi NPM lama tetap berfungsi.

## Routing domain dan kompatibilitas URL lama
Aktifkan dan uji wedding.mumix.biz.id -> wedding-frontend:3000 beserta sertifikat sebelum mengarahkan www ke mumix-frontend. Root www adalah portal baru; path lama yang tidak cocok dengan file portal dialihkan dengan 308 ke Wedding menggunakan path dan query yang sama. /assets/, /_astro/ dan /healthz adalah namespace portal. Verifikasi link LIVE, demo, collections dan login; sesi cookie host-only lama memerlukan login ulang. Rollback routing dengan mengembalikan NPM www ke Wedding jika diperlukan. Jangan mengubah volume Wedding atau nama Compose project wedding.

## Verifikasi
Jalankan `npm ci`, `npm run build`, dan `npm test` dari direktori Landing. CI membangun container, menjalankan tes HTML dan menguji health serta redirect legacy. Build Docker memakai lockfile. Untuk runner yang menambahkan CA registry, gunakan `docker build --secret id=build_ca,src=/path/ke/ca.pem .`. CA hanya tersedia pada langkah instalasi dependensi. Setelah CI lolos, lakukan review visual di mobile 390px dan desktop 1440px, keyboard dan reduced motion.
