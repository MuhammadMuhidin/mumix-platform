# Order service

| Method and path | Access | Result |
| --- | --- | --- |
| `POST /admin/orders` | Admin session | Creates an `ASSIGNED` order at version 1 from `{ customerId, themeId }`. |
| `GET /admin/orders/pending` | Admin session | Lists `ASSIGNED` orders. Publication removes the order from this query automatically. |
| `GET /internal/orders/:id/status` | Service bearer token | Reads the order status and version after a lost status update response. |
| `PATCH /internal/orders/:id/status` | Service bearer token | Synchronizes `{ status, expectedVersion }`. Allowed transitions are `ASSIGNED → LIVE → EXPIRED`. A state or version conflict returns HTTP 409. |
| `GET /orders` | Customer session | Lists all orders for the session's customer, newest first. |
| `GET /orders/history` | Customer session | Lists the session customer's `EXPIRED` orders, most recently expired first. |
| `GET /admin/monitoring` | Admin session | Returns the customer directory, `ASSIGNED` and `LIVE` orders, and the synchronized invitation status of each order. |

Customer and Admin requests use the bearer session issued by auth-service. The service checks the session through `GET /auth/session` and forwards the request ID to auth-service.

Set `ORDER_THEME_IDS` to the comma-separated IDs from the frontend's code-locked theme registry for the deployed version. Assignment rejects unknown IDs. Set `ORDER_STATUS_SYNC_TOKEN` to a high-entropy URL-safe token of at least 32 characters and provision the same credential in the invitation service. The status endpoint rejects requests until the token is configured. The invitation service should call it after applying publication or expiration and send the current order version.

Assignment and monitoring require a read contract from auth-service. The current auth-service has no `GET /users` route, so these two operations return HTTP 503 until it supplies an Admin-authenticated `GET /users` that returns `{ success: true, data: [{ id, email, role: "CUSTOMER", deletedAt, version }] }`. The directory includes customers with and without orders. `deletedAt` is null for active accounts and an ISO timestamp for inactive accounts.

Deploy the Prisma migration with `pnpm prisma migrate deploy` using this service's own PostgreSQL database. The Vitest integration suite runs the migration on ephemeral PGlite and exercises Fastify with the Prisma PostgreSQL adapter.
