# Invitation service

| Method and path | Access | Request and result |
| --- | --- | --- |
| `GET /orders/:orderId/invitation` | Order owner | Returns the invitation and its current version. |
| `PUT /orders/:orderId/invitation` | Order owner | Saves `{ expectedVersion, slug, content }`. Send version `0` for the first draft. Live content saves keep the published slug. |
| `POST /orders/:orderId/invitation/publish` | Order owner | Publishes an `ASSIGNED` invitation from `{ expectedVersion }`. |
| `GET /admin/invitations/:orderId` | Admin | Reads only the current slug, status, and invitation version. |
| `POST /admin/invitations/:orderId/expire` | Admin | Expires a `LIVE` invitation from `{ expectedVersion }`. |
| `GET /internal/public-invitations/:slug` | Media delivery token | Returns the order ID of a live invitation to the BFF. |
| `GET /:slug` | Public | Returns live content from `inv:{slug}` when the cached version matches PostgreSQL. The frontend handles the personalized greeting. |
| `POST /:slug/wishes` | Public | Creates a wish from `{ name, message, website? }`. |
| `POST /:slug/rsvp` | Public | Records `{ name, attendance, guestCount, website? }`. Select `HADIR` with a count of 1–10 or `TIDAK_HADIR` with a count of 0. |
| `GET /:slug/wishes` | Public | Lists wishes and returns aggregate attendance counts. |
| `GET /orders/:orderId/invitation/response-counts` | Order owner | Mengembalikan total RSVP dan ucapan untuk pesanan. |
| `GET /orders/:orderId/invitation/responses` | Order owner | Lists wishes and individual RSVPs. |
| `GET /themes/catalog` | Public (BFF) | Returns theme metadata, pricing and database-derived preview text from `ThemePresentation` in invitation-db. |
| `GET /theme-presentations/:themeId` | Public (BFF) | Returns `theme`, `labels`, `demoContent`, `demoMedia`, and `demoWishes` from `ThemePresentation` in invitation-db. |

Use bearer sessions from auth-service. The list routes accept `offset` and `limit` with defaults of 0 and 20. The maximum page size is 50. Guests leave the honeypot field `website` empty. Each client IP can submit five requests per invitation and endpoint in a sliding minute. Configure `INVITATION_TRUST_PROXY` with the trusted BFF address or CIDR when it forwards guest IPs.

Drafts store JSON objects. Publication requires nonempty content. Theme-specific field validation belongs to the frontend theme schema. A stale invitation version returns `409`. After expiration, public access and further mutations return `410`.

Set the same `ORDER_STATUS_SYNC_TOKEN` in invitation-service and order-service. Publish and expire return `200` when order-service confirms the update. An upstream failure returns `202` with `meta.orderSynced: false` after the invitation transition commits. The service retries pending updates from PostgreSQL in order after a restart or service outage.

Apply this service's schema to its PostgreSQL database with `pnpm prisma migrate deploy` before starting the service.


Theme renderer frontend wajib mengambil seluruh label dan teks demo dari endpoint presentasi di atas. Baris disiapkan melalui migrasi Prisma dan disimpan per `themeId` tanpa fallback nilai hardcode. Skema input JSON untuk invitation pelanggan tetap `Invitation.content` dan tidak diubah oleh refaktor ini.
