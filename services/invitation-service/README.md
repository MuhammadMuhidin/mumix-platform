# Invitation Service

Service Fastify ini menyimpan undangan, RSVP, ucapan, dan presentasi tema di `invitation-db`.

| Endpoint | Akses | Keterangan |
| --- | --- | --- |
| `GET /orders/:orderId/invitation` | Pelanggan pemilik | Ambil data dan versi. |
| `PUT /orders/:orderId/invitation` | Pelanggan pemilik | `{ expectedVersion, slug, content }`; versi `0` untuk buat; saat LIVE slug tetap. |
| `POST /orders/:orderId/invitation/publish` | Pelanggan pemilik | Publish dari `{ expectedVersion }`. |
| `GET /orders/:orderId/invitation/response-counts` | Pelanggan pemilik | Total RSVP dan ucapan. |
| `GET /orders/:orderId/invitation/responses` | Pelanggan pemilik | Rincian RSVP dan ucapan. |
| `GET /admin/invitations/:orderId` | Admin | Monitoring slug, status, versi. |
| `POST /admin/invitations/:orderId/expire` | Admin | Expire dari `{ expectedVersion }`. |
| `GET /internal/public-invitations/:slug` | Token media internal | Cari order undangan LIVE untuk BFF. |
| `GET /:slug` | Publik | Konten LIVE (cache `inv:{slug}`). |
| `GET /:slug/wishes` | Publik | Daftar ucapan dan agregat kehadiran. |
| `POST /:slug/wishes` | Publik | `{ name, message, website? }`. |
| `POST /:slug/rsvp` | Publik | `{ name, attendance, guestCount, website? }`. |
| `GET /themes/catalog` | BFF/publik | Metadata, harga, dan preview dari database. |
| `GET /theme-presentations/:themeId` | BFF/publik | `theme`, `labels`, `demoContent`, `demoMedia`, `demoWishes`. |

**Validasi:** pagination `offset=0`, `limit=20` (maksimal 50); nama tamu 1–60, ucapan 1–500 karakter. `HADIR` 1–10 tamu; `TIDAK_HADIR` 0. Kosongkan honeypot `website`. Rate limit: 5 permintaan/IP/menit untuk setiap endpoint tamu dan undangan; konfigurasi `INVITATION_TRUST_PROXY` jika BFF meneruskan IP asli.

**Status:** draf menyimpan JSON; publish menuntut data wajib dan kontrak `themeContent` frontend. `expectedVersion` basi → `409`; `EXPIRED` → `410`. `LIVE` boleh diubah kontennya tanpa ganti slug dan menghapus cache Redis. Semua payload undangan berasal dari `Invitation.content`; label/demo/metadata **hanya** `ThemePresentation`, bukan JSX tema.

**Sinkronisasi order:** samakan `ORDER_STATUS_SYNC_TOKEN` dengan order-service. Publish/expire mengembalikan `200` bila order terbarui; bila upstream gagal, `202` dengan `meta.orderSynced: false`, dan retry tertunda dari PostgreSQL. Terapkan migrasi `pnpm prisma migrate deploy` pada database milik service **sebelum** aplikasi diaktifkan.
