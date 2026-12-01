# Current acceptance status (draft stack #111–#118)

**Not production-ready. Do not merge/deploy or enable the timers until remaining acceptance gates pass.**

## Implemented in the stack
- Encrypted per-product archive, exact digest readback, authenticated catalog, 7-day daily / 30-day pre-migration retention, last verified and last successfully restored protection, quarantine for checksum corruption. Manual archives are preserved by default pending operator review.
- Experimental full-maintenance backup targets under native product deployment locks for Cash, Order, Booking and Wedding. Wedding requires a checkout whose source trees match active images and exact histories; it captures four databases, MinIO and both durable Redis stores, requires drained media queue, and restores in isolated containers.
- Isolated PostgreSQL/MinIO restore, all-public-table fingerprints, migration history, Cash financial/object checks, Booking/Order object references; Booking's original upload hash is not the re-encoded stored WebP hash.
- Experimental pre-migration backup and actual isolated migrator image rehearsal for Cash, Order, Booking and Wedding (four databases; active source inferred from immutable image tags and exact migration histories). Digest-bound review required for pending SQL; unknown SQL is high risk but cannot proceed without review. Engine upgrades and pending migration retries require separate procedures. Cash existing backup/offsite path remains; Booking manual SHA gate remains enabled.
- One-time setup detects installed products, initializes missing keys without rotation, private Telegram config and test notification, status, serial scheduler job code, timer installer guarded against unsupported daily backup, and guided restore selection/recovery plan.
- Standard-product cold MinIO volume snapshots preserve IAM, with isolated runtime read/write/deny probes and original PostgreSQL role login checks. This changes the experimental standard archive layout; old experimental logical-object archives require a compatibility restore procedure. Cash legacy backup/offsite remains unchanged.
- Production-path temporary plaintext files require a verified local dm-crypt ext4/xfs staging filesystem; restore checks local Docker storage encryption or an explicitly configured separate encrypted local daemon. Existing VPS encryption has not been verified. No automatic disk formatting or encryption is performed.
- Last successful restore is protected despite later failed tests; Telegram dedup tracks actual delivered messages; user systemd services have CPUQuota and MemoryMax.
- New code is opt-in, not active by default. Full-maintenance backup deliberately does not pretend to satisfy the approved daily read-only requirement.

## Synthetic development commands
Run only on a disposable fixture host, not production:
```sh
python3 -m unittest discover -s infra/backup/tests -v
make backup-setup # requires a suitable encrypted staging filesystem and key escrow
MUMIX_BACKUP_EXPERIMENTAL=1 MUMIX_BACKUP_ALLOW_DOWNTIME=1 make backup PRODUCT=booking
MUMIX_BACKUP_EXPERIMENTAL=1 make restore-test PRODUCT=booking
```
Ten selected local unit tests passed (archive round-trip, symlink rejection, wrong product/corruption, business-reference checks, risk classification, encrypted ancestry and Wedding source/tag mapping). The five tested modules and five test files were compared by exact Git blob hash; 10 tests ran in 1.765 s. Docker, PostgreSQL and MinIO integration, full unit suite, native operator tests and Trivy are not verified here.

## Outstanding gates
1. Server-enforced read-only maintenance for every GET/read path, auth/session/rate limiter, server action, API, webhook, public upload and background worker; do not use daily full downtime as a substitute. Scheduler READ_ONLY_PRODUCTS remains empty and activation fails closed.
2. Prove actual isolated Docker restore on fixtures: pg_dump/roles/ACL, MinIO canonical IAM/policy recovery and original runtime credential verification for standard adapters, Wedding physical volume roundtrip and queue reconciliation, real migration operator images, major engine upgrade, aggregate disk/CPU/RAM and failure cleanup.
3. Wedding pre-migration code now resolves a compatible active source and rehearses four-domain migrations; actual native integration, source resolution, multi-domain failure recovery and operator images still need runtime acceptance. Cash/Order/Booking experimental wiring must prove pending/retry safety and restoration of old frontend on pre-SQL failure. Remove Booking SHA only after replacement passes.
4. Implement safe persistent recovery target and production promotion/cutover with explicit operator confirmation, post-snapshot reconciliation and old-volume preservation. Current guided recovery only performs isolated verification and writes a plan; no production restore.
5. Verify the new encrypted staging and Docker-root requirements, key escrow and available capacity on a disposable host. Systemd resource controls exist but bounded overload retry/reboot and scheduler acceptance remain; Telegram delivery, dedup and weekly summary integration tests are pending.
6. Product-specific business acceptance and security scan. No new timer, database, or production host changes were made by this PR stack.

Full failure matrix: wrong product/key, corrupt/truncated archive, symlinks and traversal, wrong volumes, disk full, failed dump/encryption, failed restore/migration, concurrent update/backup, pending retry, stale release, queue drain/recovery, Telegram failure, reboot catch-up, retention and incompatible rollback.

## Read-only validation from an unmerged checkout
`make backup-check` runs syntax checks and unit tests with synthetic data; it does not deploy or invoke Docker. `make backup-preflight` measures known active data volume allocation using read-only Docker inspection and `du`, estimates seven daily and one migration copy per product plus peak workspace and a host reserve. It never stops containers or reads `.env` values. Estimates are not guarantees and exclude additional retained manual/migration archives. Run outside peak load. A missing encrypted filesystem is a blocker, not an instruction to modify production disks. Both commands can run in a separate detached Git worktree without merging.

## Real engine smoke on a dedicated test daemon
`python3 -B infra/backup/fixture_check.py --confirm-empty-disposable-daemon` runs a synthetic Order PostgreSQL/MinIO round-trip including original role login, restored IAM allow/deny and row/object fingerprints. It refuses any Docker daemon with an existing container or volume and needs the pinned Order images already present. Use a separate disposable host, not the production VPS. No production secret, archive or Compose project is read. This is a limited smoke, not a substitute for the outstanding four-product acceptance matrix; it has not run in the connector environment.

## Separate encrypted restore daemon (optional, not automatically provisioned)
Existing unencrypted production Docker roots can remain untouched. An administrator may prepare a separate local Unix-socket Docker daemon with an encrypted data-root and stage filesystem, isolated from production networks. Setup can record the socket, after checking a different daemon ID, disjoint encrypted root and no existing containers or volumes. Restore/rehearsal use that socket only; production snapshot commands still use the original daemon. Exact pinned image IDs must be preloaded into the isolated daemon by the operator. No automatic partitioning, daemon startup, image transfer or production-root migration occurs. This alternative has not been runtime-tested; capacity must include the dedicated root. Leaving the socket unconfigured does not bypass the original encryption check.

## VPS inventory and additional unit-test evidence
Operator supplied: 4 CPU, 15 GiB total RAM, 9.1 GiB available RAM, 2 GiB swap, 43 GiB free on 116 GiB root ext4 over LVM, Docker root `/var/lib/docker`. No dm-crypt layer was shown. This does not establish usable encrypted staging or archive capacity. Do not format, repartition, prune, resize, or migrate any production storage to satisfy the new checks. The preflight reports measured allocation; the separate encrypted daemon is an optional architecture change requiring operator provisioning and real integration tests.

Seven new selected unit tests passed locally (capacity calculations, volume identity, mock volume measurement, default socket rejection, separate daemon ID/root and empty target checks, fallback encryption requirement). Exact Git blob hashes: `preflight.py` eb9fa31b80a0f1292de165681719d3efa4b733b7, `test_preflight.py` fb4a8d9fed128d51e2e0ca0dd17a024896e28b9d, `restore_daemon.py` 4c0925439fe635dc90c9beeb8b7a3592cf751620, `test_restore_daemon.py` e4ec1b193941e15786c1cadce69970335504735c. Dependency imports and Docker interactions were mocked; tests ran in 0.007s. This is not full-suite or actual engine evidence. The fixture smoke has not run. Maintenance read-only, schedule activation and production recovery cutover remain unimplemented; do not mark the stack production-ready.
