# Mumix
Portal utama dan katalog aplikasi Mumix di https://www.mumix.biz.id/. Brand publik: Mumix, tanpa label Store. Cash, Order dan Booking tersedia melalui tautan langsung ke masing-masing aplikasi.

## Stack
Astro static output, Tailwind CSS, CSS motion dengan reduced-motion, Nginx Alpine, Docker Compose. Node hanya digunakan pada build; tidak ada backend/database/Redis pada runtime.

## Deploy
Prasyarat Docker Compose v2, GNU Make, Git, NPM pada external network proxy. Dari root, jalankan `make config PRODUCT=landing` dan `make deploy PRODUCT=landing`; untuk update, `git pull --ff-only` lalu `make update PRODUCT=landing`. Target root memakai checkout saat ini dan hanya me-rollout portal. Tidak ada prune global. Ukur CPU/RAM terhadap beban host (default 0,5 CPU/128 MiB).
NPM: www.mumix.biz.id -> http://landing-frontend:8080; HTTPS ditangani NPM. Jangan expose port host. Project Compose bernama landing melalui `name: landing`; jangan override COMPOSE_PROJECT_NAME dengan nama lain. Gunakan hanya DNS `landing-frontend` pada NPM; alias lama dihapus. Jika upstream sebelumnya port 80, ubah ke 8080 saat rollout image non-root ini dan kembalikan port sebelumnya jika rollback ke image lama.

### Transisi dari container lama

Perubahan identitas dari project `mumix` ke `landing` membutuhkan satu kali cutover operator. Jangan menjalankan `docker compose down` pada project lain atau melakukan prune. Container lama tidak dihapus otomatis.

1. Pastikan `docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}}' mumix-frontend` menghasilkan `mumix frontend`. Jika berbeda, hentikan prosedur dan periksa identitasnya. Simpan image lama dengan `id=$(docker inspect --format '{{.Image}}' mumix-frontend); docker image tag "$id" "landing-frontend:rollback-${id#sha256:}"` setelah identitas diverifikasi.
2. Dari root rilis baru, jalankan `make update PRODUCT=landing` (atau `make deploy PRODUCT=landing`), lalu `make verify PRODUCT=landing`. Pastikan `landing-frontend` sehat. Container lama tetap berjalan selama tahap ini; alias lama dapat sementara menunjuk kedua container.
3. Di NPM, ubah upstream www menjadi `landing-frontend`, port `8080`, skema HTTP. Simpan konfigurasi, lalu jalankan `make verify PRODUCT=landing VERIFY_PUBLIC=1`.
4. Setelah berhasil, jalankan `docker stop mumix-frontend`, ulangi verifikasi publik, dan hapus hanya container lama dengan `docker rm mumix-frontend` setelah yakin tidak diperlukan. Jika verifikasi gagal sebelum penghapusan, hidupkan kembali container lama dan pulihkan upstream NPM; bila perlu hentikan container baru agar alias lama tidak ambigu. Alias lama tidak tersedia pada container baru.

## Routing domain
Arahkan www.mumix.biz.id ke landing-frontend:8080 melalui NPM. Path yang tidak tersedia mengembalikan HTTP 404; /assets/, /_astro/ dan /healthz adalah namespace portal.
