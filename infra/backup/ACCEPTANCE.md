# Current acceptance status (draft stack #111–#118)

**Not production-ready. Do not merge/deploy or enable the timers until remaining acceptance gates pass.**

## Implemented in the stack
- Encrypted per-product archive, exact digest readback, authenticated catalog, 7-day daily / 30-day pre-migration retention, last verified and last successfully restored protection, quarantine for checksum corruption. Manual archives are preserved by default pending operator review.
- Experimental full-maintenance backup targets under native product deployment locks for Cash, Order, Booking and Wedding. Wedding requires a checkout whose source trees match active images and exact histories; it captures four databases, MinIO and both durable Redis stores, requires drained media queue, and restores in isolated containers.
- Isolated PostgreSQL/MinIO restore, all-public-table fingerprints, migration history, Cash financial/object checks, Booking/Order object references; Booking's original upload hash is not the re-encoded stored WebP hash.
- Experimental pre-migration backup and actual isolated migrator image rehearsal for Cash, Order, Booking. Digest-bound review required for pending SQL; unknown SQL is high risk but cannot proceed without review. Engine upgrades and pending migration retries require separate procedures. Cash existing backup/offsite path remains; Booking manual SHA gate remains enabled.
- One-time setup detects installed products, initializes missing keys without rotation, private Telegram config and test notification, status, serial scheduler job code, timer installer guarded against unsupported daily backup, and guided restore selection/recovery plan.
- New code is opt-in, not active by default. Full-maintenance backup deliberately does not pretend to satisfy the approved daily read-only requirement.

## Synthetic development commands
Run only on a disposable fixture host, not production:
```sh
python3 -m unittest discover -s infra/backup/tests -v
make backup-keys
MUMIX_BACKUP_EXPERIMENTAL=1 MUMIX_BACKUP_ALLOW_DOWNTIME=1 make backup PRODUCT=booking
MUMIX_BACKUP_EXPERIMENTAL=1 make restore-test PRODUCT=booking
```
The current environment ran the four reference validation unittest cases against exact Git blob hashes. Docker, PostgreSQL and MinIO integration, full unit suite, native operator tests and Trivy are not verified here.

## Outstanding gates
1. Server-enforced read-only maintenance for every GET/read path, auth/session/rate limiter, server action, API, webhook, public upload and background worker; do not use daily full downtime as a substitute. Scheduler READ_ONLY_PRODUCTS remains empty and activation fails closed.
2. Prove actual isolated Docker restore on fixtures: pg_dump/roles/ACL, MinIO canonical IAM/policy recovery and original runtime credential verification for standard adapters, Wedding physical volume roundtrip and queue reconciliation, real migration operator images, major engine upgrade, aggregate disk/CPU/RAM and failure cleanup.
3. Wedding pre-migration integration requires a trustworthy active source revision and release state/rehearsal for four DBs. Cash/Order/Booking experimental wiring must prove pending/retry safety and restoration of old frontend on pre-SQL failure. Remove Booking SHA only after replacement passes.
4. Implement safe persistent recovery target and production promotion/cutover with explicit operator confirmation, post-snapshot reconciliation and old-volume preservation. Current guided recovery only performs isolated verification and writes a plan; no production restore.
5. Encrypted staging filesystem/key escrow and capacity verification on VPS; final GPG archive is encrypted, temporary plaintext workspace is private but not independently encrypted. Systemd CPU/RAM enforcement for host work, bounded overload retry/reboot and scheduler acceptance; Telegram delivery, dedup and weekly summary integration tests.
6. Product-specific business acceptance and security scan. No new timer, database, or production host changes were made by this PR stack.

Full failure matrix: wrong product/key, corrupt/truncated archive, symlinks and traversal, wrong volumes, disk full, failed dump/encryption, failed restore/migration, concurrent update/backup, pending retry, stale release, queue drain/recovery, Telegram failure, reboot catch-up, retention and incompatible rollback.
