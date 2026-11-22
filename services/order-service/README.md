# Order Service

| Endpoint | Akses | Fungsi |
| --- | --- | --- |
| `POST /admin/orders` | Admin | Buat order `ASSIGNED` versi 1 dari `{ customerId, themeId }`. |
| `GET /admin/orders/pending` | Admin | Daftar `ASSIGNED`; setelah publish otomatis hilang. |
| `GET /admin/monitoring` | Admin | `customers`, `activeOrders`, `expiredOrders`, `invitationStatuses`. |
| `GET /orders` | Pelanggan | Semua order sendiri, terbaru dahulu. |
| `GET /orders/history` | Pelanggan | Order `EXPIRED` sendiri, terbaru kedaluwarsa dahulu. |
| `GET /internal/orders/:id/status` | Token antarlayanan | Baca status/versi setelah respons status hilang. |
| `PATCH /internal/orders/:id/status` | Token antarlayanan | `{ status, expectedVersion }`; hanya `ASSIGNED → LIVE → EXPIRED`, konflik `409`. |

Permintaan Admin/pelanggan memakai bearer session auth-service (`GET /auth/session`) dan meneruskan `x-request-id`. Assignment hanya untuk pelanggan aktif dari `GET /users` dan tema yang terdaftar **aktif** di `order-db.ThemeAvailability`; status tema dicek atomik dengan `FOR SHARE` dalam transaksi. `GET /admin/themes` mengembalikan seluruh tema (aktif maupun nonaktif), sedangkan `PATCH /admin/themes/:themeId/availability` memakai `expectedVersion` dan menolak penonaktifan jika ada pesanan ASSIGNED/LIVE. Tidak ada allowlist tema di ENV.

`ORDER_STATUS_SYNC_TOKEN` wajib token URL-safe acak ≥32 karakter dan sama dengan invitation-service. Endpoint internal menolak akses tanpa token; sinkronisasi memakai versi order saat ini. Monitoring juga mencakup pelanggan tanpa pesanan (`deletedAt = null` berarti aktif).

Jalankan migrasi Prisma terhadap `order-db` sebelum aplikasi. Enam tema bawaan mempertahankan status aktifnya; default `ThemeAvailability.active=false` untuk tema baru. Registrasikan ID melalui migrasi baru bersama `ThemePresentation` di `invitation-db`, lalu aktifkan setelah renderer dan demo diverifikasi. Unit/integration test Vitest memakai PGlite + Prisma PostgreSQL adapter.
