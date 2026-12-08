# Mumix
Portal utama dan katalog aplikasi Mumix di https://www.mumix.biz.id/. Brand publik: Mumix, tanpa label Store. Wedding, Cash, Order dan Booking tersedia melalui tautan langsung ke masing-masing aplikasi.

## Stack
Astro static output, Tailwind CSS, CSS motion dengan reduced-motion, Nginx Alpine, Docker Compose. Node hanya digunakan pada build; tidak ada backend/database/Redis pada runtime. Artwork undangan adalah ilustrasi lokal, bukan screenshot tema LIVE. Ornamen blossom berasal dari aset landing mumix-wedding.

## Deploy
Prasyarat Docker Compose v2, GNU Make, Git, NPM pada external network proxy. Dari root, jalankan `make config PRODUCT=landing` dan `make deploy PRODUCT=landing`; untuk update, `git pull --ff-only` lalu `make update PRODUCT=landing`. Target root memakai checkout saat ini dan hanya me-rollout portal. Tidak ada prune global. Ukur CPU/RAM terhadap beban host (default 0,5 CPU/128 MiB).
NPM: www.mumix.biz.id -> http://landing-frontend:8080; HTTPS ditangani NPM. Jangan expose port host. Project Compose bernama landing melalui `name: landing`; jangan override COMPOSE_PROJECT_NAME dengan nama lain. Alias `mumix-frontend` dan `store-frontend` dipertahankan. Jika upstream sebelumnya port 80, ubah ke 8080 saat rollout image non-root ini dan kembalikan port sebelumnya jika rollback ke image lama.

### Transisi dari container lama

Perubahan identitas dari project `mumix` ke `landing` membutuhkan satu kali cutover operator. Jangan menjalankan `docker compose down` pada project lain atau melakukan prune. Container lama tidak dihapus otomatis.

1. Pastikan `docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}}' mumix-frontend` menghasilkan `mumix frontend`. Jika berbeda, hentikan prosedur dan periksa identitasnya. Simpan image lama dengan `id=$(docker inspect --format '{{.Image}}' mumix-frontend); docker image tag "$id" "mumix-store-frontend:rollback-${id#sha256:}"` setelah identitas diverifikasi.
2. Dari root rilis baru, jalankan `make update PRODUCT=landing` (atau `make deploy PRODUCT=landing`), lalu `make verify PRODUCT=landing`. Pastikan `landing-frontend` sehat. Container lama tetap berjalan selama tahap ini; alias lama dapat sementara menunjuk kedua container.
3. Di NPM, ubah upstream www menjadi `landing-frontend`, port `8080`, skema HTTP. Simpan konfigurasi, lalu jalankan `make verify PRODUCT=landing VERIFY_PUBLIC=1`.
4. Setelah berhasil, jalankan `docker stop mumix-frontend`, ulangi verifikasi publik, dan hapus hanya container lama dengan `docker rm mumix-frontend` setelah yakin tidak diperlukan. Jika verifikasi gagal sebelum penghapusan, hidupkan kembali container lama dan pulihkan upstream NPM; bila perlu hentikan container baru agar alias lama tidak ambigu. Alias `mumix-frontend` dan `store-frontend` tetap tersedia pada container baru untuk kompatibilitas, bukan sebagai nama container kanonis.

## Routing domain dan kompatibilitas URL lama
Aktifkan dan uji wedding.mumix.biz.id -> wedding-frontend:3000 beserta sertifikat sebelum mengarahkan www ke landing-frontend. Root www adalah portal baru; path lama yang tidak cocok dengan file portal dialihkan dengan 308 ke Wedding menggunakan path dan query yang sama. /assets/, /_astro/ dan /healthz adalah namespace portal. Verifikasi link LIVE, demo, collections dan login; sesi cookie host-only lama memerlukan login ulang. Rollback routing dengan mengembalikan NPM www ke Wedding jika diperlukan. Jangan mengubah volume Wedding atau nama Compose project wedding.

## Verifikasi
Jalankan `npm ci`, `npm ci --prefix tooling`, `npm run lint`, `npm run typecheck`, `npm run build`, dan `npm test` dari direktori Landing. CI menjalankan lint, typecheck Astro, unit test, build, integrasi HTTP/Nginx (termasuk health dan redirect legacy), serta security scan. Tooling statis memakai lockfile tersendiri dan tidak ikut image runtime. Build Docker memakai lockfile. Runtime Nginx tetap memakai digest base yang dipin; paket Alpine yang terdampak CI 207 diperbarui dari repositori Alpine dengan versi minimum perbaikan (BusyBox 1.37.0-r32, OpenSSL 3.5.10-r0, libxml2 2.13.9-r5). Build gagal jika versi minimum tidak tersedia; image hasil build tetap harus lulus scan HIGH/CRITICAL dan integration test. Versi paket patch aktual dapat berubah mengikuti repositori Alpine, bukan snapshot yang sepenuhnya reproducible. Untuk runner yang menambahkan CA registry, gunakan `docker build --secret id=build_ca,src=/path/ke/ca.pem .`. CA hanya tersedia pada langkah instalasi dependensi. Setelah CI lolos, lakukan review visual di mobile 390px dan desktop 1440px, keyboard dan reduced motion.

Resource: salin `.env.example` ke `.env` jika belum ada (jangan timpa file existing), lalu sesuaikan `FRONTEND_CPUS` dan `FRONTEND_MEMORY`. Jalankan `make resources PRODUCT=landing` dari root untuk menerapkan limit pada container aktif tanpa build. Default tetap 0.5 CPU dan 128m.
