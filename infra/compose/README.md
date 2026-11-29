# Konfigurasi Compose per produk

`make config PRODUCT=<produk>` memvalidasi konfigurasi kanonis tanpa mencetak ENV yang sudah di-resolve. Pakai perintah produk di bawah untuk fixture lokal. `make status PRODUCT=<produk>` melihat service pada project terpilih.

| Produk | Compose dan konfigurasi | Identitas dan ingress | Data persisten |
| --- | --- | --- | --- |
| Landing | `apps/landing/docker-compose.yml`. Build statis tanpa kredensial runtime. | Project `mumix`. `www.mumix.biz.id` menuju `mumix-frontend:80` pada network `proxy`. Alias `store-frontend` tetap tersedia. | Tanpa volume. |
| Wedding | `apps/wedding/docker-compose.yml`. `.env` dari `.env.example` untuk instalasi baru. Gunakan `.env` existing saat berpindah checkout. | Project `wedding`. `wedding.mumix.biz.id` menuju `wedding-frontend:3000` pada `proxy`. Network privat, alias, serta profile `provision` tetap dikelola produk. | `wedding_postgres-data`, `wedding_auth-redis-data`, `wedding_redis-data`, `wedding_minio-data`. |
| Cash | `apps/cash/docker-compose.yml` dan `docker-compose.prod.yml`. `docker-compose.proxy.yml` opsional sesuai konfigurasi operator. | Project `cash`, domain `cash.mumix.biz.id`. Ingress memakai Caddy/loopback atau `cash-frontend:3000` di network NPM existing. | `cash_postgres`, `cash_objects`, `cash_signatures` dan state `/var/lib/mumix-cash/cash`. |

Hanya ingress produk yang memakai network eksternal yang sama. Database, sesi, Redis, object storage dan scanner tetap mengikuti boundary per produk. Simpan `.env` Wedding dan `stack.env` Cash di tempat yang disetujui. Gunakan hak akses privat. **Pertahankan credential, volume, project dan state operator saat cutover.**

| Produk | Health yang dipakai | Batas dan log yang berlaku |
| --- | --- | --- |
| Landing | `/healthz` | 0,5 CPU, 128 MiB, 64 PID, log `json-file` rotasi `10m` × `3`. |
| Wedding | Health Compose per service, readiness katalog sebelum ingress pada deploy/update/rollback. | CPU sesuai `WEDDING_*_CPUS`, RAM dan PID sesuai service. Rotasi `json-file` 10m × 3 pada seluruh service termasuk provisioning. |
| Cash | `/api/health/live` dan `/api/health/ready` | CPU/RAM dari state per service dan logging `local` rotasi `10m` × `3` pada seluruh service overlay production termasuk provisioning. |

Validasi fixture Wedding dari direktori produknya dengan `docker compose --env-file .env.example --profile provision config --quiet`. Untuk Cash ikuti [runbook operator](../../apps/cash/docs/operations.md) dan gunakan state sintetis privat. Landing memvalidasi langsung dengan `docker compose config --quiet`. [Prosedur deployment dan rollback](../deploy/README.md)
