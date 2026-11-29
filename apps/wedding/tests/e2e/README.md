# Playwright E2E

Jalankan terhadap **stack pengujian terisolasi**, bukan produksi: empat database PostgreSQL yang sudah dimigrasi, seluruh service, Redis, MinIO privat, dan media-worker. Siapkan `ADMIN_WA` dan `MEDIA_DELIVERY_TOKEN`. Pastikan migrasi tema di kedua database telah berjalan (termasuk Botanical dan Nocturne yang aktif); tidak diperlukan konfigurasi daftar tema di ENV.

Seed Admin setelah auth-service hidup:

```sh
export ADMIN_EMAIL ADMIN_PASSWORD
docker compose exec -e ADMIN_EMAIL -e ADMIN_PASSWORD auth-service node dist/create-admin.js
```

Jalankan browser test dari root repository:

```sh
pnpm --dir tests/e2e install --frozen-lockfile
pnpm --dir tests/e2e exec playwright install chromium
export E2E_BASE_URL=http://localhost:3000
export E2E_ADMIN_EMAIL="$ADMIN_EMAIL" E2E_ADMIN_PASSWORD="$ADMIN_PASSWORD"
pnpm --dir tests/e2e test
```

Pilih Chromium alternatif dengan `E2E_CHROMIUM_PATH`. Jika memakai reverse proxy, gunakan URL HTTPS frontend. Tes membuat pelanggan, order, RSVP, dan ucapan unik; jangan arahkan ke database produksi. CI full-stack (setelah digabung) akan menjalankan tes ini dengan migrasi dan kredensial sementara.

Untuk CI, job Playwright dipasang pada runner `ubuntu-24.04` (bukan `ubuntu-latest`): Playwright `1.57.0` belum mendukung instalasi Chromium pada Ubuntu 26.04. Pengujian lokal tetap bisa memakai OS yang didukung versi Playwright terpasang.
