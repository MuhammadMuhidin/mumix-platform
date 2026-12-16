# System notifications

Nama publik produk existing: Kas (`cash`), Resto (`order`), Reservasi (`booking`), Kos (`kos`), Laundry (`laundry`), Absen (`absen`). ID routing dan event existing tidak berubah hanya karena rebranding.

Implementation for the 16 approved event types. The existing password recovery library, token outbox and worker are preserved. Notification jobs have their own persistent outbox in each product, and SMTP transport, Indonesian templates and branding reuse the shared package.

| Product | Event types |
| --- | --- |
| Order | 4 account, 6 subscription |
| Booking | 4 account, 6 subscription, 4 booking |
| Cash | 4 account, 7 subscription, 1 proof |
| Kos, Laundry, Absen | 4 account, 6 subscription per product |

## Delivery contract

- Only committed account and business changes enqueue notifications. Database errors roll back the source transaction; SMTP itself always runs outside it and cannot roll back a committed transaction.
- Scope and subject IDs are persisted, not recipients, raw tokens, private links, or SMTP credentials. Recipients are resolved from authoritative account records at dispatch. Legacy invalid addresses are skipped.
- Outboxes are product-local. Control role RLS policies restrict Order and Cash; Cash proof capture uses the existing privileged finalize transaction, with a separate boolean-only pending-proof check for control. Booking uses existing runtime grants.
- Stable event identity and Message-ID prevent duplicate queue entries. SMTP is at-least-once, not exactly-once: acceptance followed by a lost database acknowledgement can cause duplicate delivery. SMTP acceptance does not prove inbox delivery.
- Claims use SKIP LOCKED, a two-minute lease and claim fencing. Transient failures retry at 1, 5 and 15 minutes, four attempts maximum. Terminal metadata is retained for 30 days. Workers poll every 30 seconds and are idle if SMTP is unconfigured.
- Conservative per-product limit: 60 new-notification claim attempts per WIB day, with the last 10 reserved for account security. Existing password recovery and email-change notices are prioritized and not counted in this limit. This is not a global Gmail quota guarantee; the six products share a sender.
- H-7/H-1 reminders are scheduled at 08:00 WIB, valid until the end of that local day or the actual deadline, whichever comes first. Existing active subscriptions receive only future reminders, not historical mail. Activation/renewal/expiry and outstanding service actions are revalidated before delivery. Other events expire after 24 hours.

## CI and release

Run Platform Full CI WSL, product=all, on the PR branch. Shared contracts run under the existing `node --test packages/shared-smtp/index.test.mjs` entrypoint; sync uses `python3 -B packages/shared-smtp/sync.py --check`. Product tests cover SQL migrations, transactional capture, renewal, restricted roles and deduplication. Cash proof storage/scanner integration requires full runtime CI, not the lightweight gate.

This notification contract does not claim a production deployment or real SMTP test. Do not merge on an unverified light gate; run full release validation before production deployment, especially the Cash proof storage path.

Base audited: 0d8802d3062b7534a654d978bba65eb276a30e89 (PR #270).
