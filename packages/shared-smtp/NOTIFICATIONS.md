# System notifications

Use the [shared SMTP transport](README.md) and Indonesian product templates. Keep notification jobs separate from password and email-change tokens.

| Product | Account | Subscription | Domain events |
| --- | ---: | ---: | --- |
| Resto | 4 | 6 | None |
| Reservasi | 4 | 6 | 4 booking events |
| Kas | 4 | 7 | 1 proof event |
| Kos, Laundry and Absen | 4 each | 6 each | None |

## Delivery guarantees

Enqueue in the same transaction as the business change. Roll back on database failure. Resolve recipients from authoritative account records at dispatch. Persist subject and scope IDs without raw tokens, private URLs or SMTP credentials. Restrict access through product roles and RLS.

Use stable event keys and Message-IDs. Claim work with `FOR UPDATE SKIP LOCKED`, a two-minute lease and claim fencing. Send outside the transaction. Retry temporary failures after 1, 5 and 15 minutes, up to four attempts. Retain terminal metadata for 30 days. A lost acknowledgement can cause duplicate delivery. SMTP acceptance alone cannot establish inbox delivery.

Limit new notification claims to 60 per product per WIB day. Reserve the last ten for account security. Schedule reminders seven days and one day before expiry at 08:00 WIB. Stop at local day end or the actual deadline, whichever comes first. Preserve the separate recovery flow.

Test rollback, duplicate events, lease expiry, stale claims, quota boundaries, retries and recipient changes. Use disposable fixtures and the [shared CI gates](../../infra/runner/README.md).
