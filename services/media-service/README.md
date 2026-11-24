# Media Service dan Worker

API internal; BFF meneruskan bearer session pelanggan. Service memeriksa kepemilikan, status, dan `expectedVersion` lewat order-service. Order `EXPIRED` → `410`, versi basi → `409`. Penggantian media (`replacesId`) tersedia pada `ASSIGNED` dan `LIVE`; media terpasang tidak dapat dihapus langsung.

| Endpoint | Data | Hasil |
| --- | --- | --- |
| `GET /orders/:orderId/media?expectedVersion=...` | Versi order | Daftar media terpasang. |
| `POST /orders/:orderId/media/uploads` | `{ expectedVersion, contentType, sizeBytes, replacesId? }` | `201`: asset `PENDING` dan URL MinIO PUT berlaku 15 menit. |
| `POST /orders/:orderId/media/:id/confirm` | `{ expectedVersion }` | Verifikasi ukuran/tipe/bytes, simpan `ATTACHED`, jadwalkan olah; panggil ulang untuk melihat variants. |
| `DELETE /orders/:orderId/media/:id` | `{ expectedVersion }` | `204` membatalkan `PENDING`; menghapus `ATTACHED` langsung ditolak `409`. |
| `GET /internal/orders/:orderId/media/:id` | `MEDIA_DELIVERY_TOKEN` | URL GET singkat untuk media terpasang. |

**Upload:** kirim bytes persis dengan `Content-Type` dan `Content-Length` pada URL presigned menggunakan endpoint MinIO internal. Per order maksimal **10 foto** JPEG/PNG/WebP @ **5 MiB** dan **1 video** MP4 @ **50 MiB**; slot `PENDING` dihitung. Untuk mengganti, kirim `replacesId` dengan jenis media sama; gunakan ID logis dari daftar media untuk `replacesId`. File lama tetap dilayani sampai worker menyelesaikan seluruh varian pengganti, lalu perpindahan slot atomik mempertahankan ID logis dan menandai file lama `ORPHANED`. Pembatalan/kedaluwarsa reservasi atau olahan pengganti yang tertunda mengembalikan file semula.

**Worker:** API memakai `pnpm start`; pekerja terpisah `pnpm start:worker` (`PORT=4005`). Gunakan PostgreSQL, Redis, dan bucket MinIO privat yang sama; runtime membuat bucket bila belum tersedia. FFmpeg wajib tersedia dalam image worker. BullMQ menghasilkan WebP ≤2560px (kualitas 90, tanpa upscale), JPEG OG 1200×630 <300 KB, video MP4 H.264 720p. Rekonsiliasi setiap menit; GC pukul 00:00 UTC membuang `PENDING` >24 jam, `ORPHANED` >7 hari, dan staging terpakai yang kedaluwarsa.

**Migrasi:** gunakan image khusus `infra/deploy/migrate.Dockerfile` (sama seperti `make deploy` / `make update`), bukan asumsi adanya Prisma CLI pada image runtime. Contoh dari root repo:

```sh
docker build -f infra/deploy/migrate.Dockerfile -t wedding-media-migrations services/media-service
docker run --rm --network wedding-internal -e DATABASE_URL="$DATABASE_URL" wedding-media-migrations
```

Samakan `MEDIA_DELIVERY_TOKEN` antara BFF, media API, dan invitation-service. BFF mengonfirmasi undangan masih LIVE sebelum meneruskan media publik.

Peningkatan kualitas berlaku untuk pemrosesan foto baru; hasil olahan lama tetap tersedia dan tidak diubah otomatis. File asli tetap privat.
