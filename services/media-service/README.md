# Media service

The API is internal. Forward the customer's bearer session to it through the BFF. Media-service validates the session, order ownership, state, and requested order version against order-service. Each media mutation requires an `ASSIGNED` order. An expired order returns 410 and a live or stale order returns 409.

| Method and path | Request JSON | Result |
| --- | --- | --- |
| `GET /orders/:orderId/media?expectedVersion=...` | — | Lists attached assets for the owned, editable order. |
| `POST /orders/:orderId/media/uploads` | `{ expectedVersion, contentType, sizeBytes, replacesId? }` | Returns 201 with a `PENDING` asset and a 15-minute MinIO PUT URL. |
| `POST /orders/:orderId/media/:id/confirm` | `{ expectedVersion }` | Verifies the staged bytes, stores the original, and returns the `ATTACHED` asset. Repeat the request to retrieve the generated variant keys when processing finishes. |
| `DELETE /orders/:orderId/media/:id` | `{ expectedVersion }` | Cancels a reservation and marks it `ORPHANED`. A direct delete of attached media returns 409. |

Send the unchanged bytes to the signed URL with the returned `Content-Type` and `Content-Length`. Use the internal MinIO endpoint from the BFF. Uploads must match the exact reservation. The limits are ten JPG, PNG, or WebP photos of up to 5 MiB each and one MP4 video of up to 50 MiB per order. Reservations count toward the quota.

To replace an attached file, supply its ID as `replacesId` and reserve the same media kind. The prior file remains available while its replacement reserves the same slot. Confirmation marks the old asset `ORPHANED`. Canceling the reservation or letting it expire restores the old asset to its normal state.

## Worker and deployment

Start the API with `pnpm start` and the worker with `pnpm start:worker` after building. Both use the same PostgreSQL, Redis, and MinIO settings from `.env.example`. Set the worker's `PORT` to 4005 if using the API's environment file. The API and worker create the configured private MinIO bucket if it is missing. Both processes use FFmpeg executables from the container image.

Run `pnpm prisma migrate deploy` with a connection to `media-db` before starting the API and worker. To run migrations on the Compose network, build the migration image with `docker build --target build -t wedding-media-migrations services/media-service`. With `DATABASE_URL` exported for `media-db`, run `docker run --rm --network wedding-internal -e DATABASE_URL wedding-media-migrations pnpm prisma migrate deploy`.

The worker writes WebP photos up to 1920px on the longest side, 1200×630 JPEG Open Graph thumbnails under 300 KB, and 720p H.264 MP4 videos. It reconciles unprocessed attachments every minute to recover missed queue submissions. At midnight UTC, it removes pending assets older than 24 hours, orphaned assets older than seven days, and expired staging objects for attached assets.

Set the same `MEDIA_DELIVERY_TOKEN` on the API and BFF. The internal delivery endpoint returns a short-lived MinIO GET URL for an attached asset. The BFF checks the live invitation and streams the file on the public origin.
