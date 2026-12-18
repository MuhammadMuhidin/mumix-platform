# Migration backups and recovery

Use [root operations](../README.md) with a clean, approved revision. Preserve configuration, outbox keys, PostgreSQL roles, private objects, original state and image IDs. Landing has no database. Never edit applied migrations, reset a production database or attach an unverified engine to an existing volume.

## Before an update

1. Check free space, ownership, PostgreSQL tools, prior release IDs and pending state. Use one operator account. Keep private directories at 0700 and files at 0600. Existing Resto and Reservasi parent directories may be 0755 if group and public writes are denied. Reject symlinks.
2. Schedule downtime and take a recoverable backup. From the root, run `(cd apps/order && python3 -B infra/ops.py backup)` with the intended business app directory. Preserve the verified archive, manifest and marker. Kos, Laundry and Absen need database-only archives. Include MinIO for Kas, Resto and Reservasi. Follow the [Kas recovery procedure](../../apps/cash/README.md#operations) for ledger and private object checks.
3. Run `make update PRODUCT=order` with the intended ID. Resto, Reservasi, Kos, Laundry and Absen verify an automatic PostgreSQL snapshot before schema changes. Matching schemas need no new migration snapshot. Kas also protects storage and ledger reconciliation. Backup failure blocks migration.

Migration snapshots under `apps/<id>/.state/<id>/migration-backups/` use custom PostgreSQL dumps, full reads through `pg_restore` and SHA-256 manifests. Preserve every pending reference. Database snapshots exclude object data, global roles and host configuration. Keep independent encrypted copies, define retention and monitor disk space.

## Failure and retry

Stop on unknown history, checksum mismatch, identity mismatch or partial provisioning. Preserve the original revision, secrets, archives, logs and pending record. Fix the reported cause and retry with compatible inputs. After history changes, the initial backup evidence remains mandatory. Do not delete a pending marker to force progress.

Before migration, Resto or Reservasi can recover a compatible active frontend with `make restart PRODUCT=order` or `make restart PRODUCT=booking`. The operator checks identity and history and can release the snapshot reference while retaining the archive. A later retry takes a fresh snapshot. Once migration starts, follow native guards. Roll forward or restore in isolation when the old image is incompatible.

## Reservasi cutover

1. Resolve pending releases. Verify the original database, objects and keys can be restored. Run `make config PRODUCT=booking` with exactly one original configuration, `.env` or `.state/booking/stack.env` under the app.
2. With a complete legacy configuration the operator adds unique `CONTROL_PASSWORD`, `TENANT_PASSWORD` and `PUBLIC_PASSWORD` while preserving `MIGRATOR_PASSWORD` and `RUNTIME_PASSWORD`. Recover incomplete sets from backup. Secure the expanded configuration.
3. Run `make update PRODUCT=booking`. The operator checks history, stops the frontend, verifies backup, provisions roles via stdin and tests login. Migration 0018 revokes legacy access transactionally. After validating all three pools and excluding active legacy sessions, retirement sets `booking_runtime` to `NOLOGIN PASSWORD NULL` and revokes CONNECT. Retain the role for historical replay.
4. Run `make verify PRODUCT=booking` and `python3 -B infra/deploy/database-security.py booking`. Check login, tenant isolation, catalogue, private links and reconciliation before routing traffic. On failure stop legacy clients safely. Never restore legacy access on the new schema.

## Off-host copies and drills

Set the following shell variables to verified values before use. The export destination must be an existing private operator-owned directory on a separate filesystem. Use the full trusted recipient fingerprint. Verify decryption and off-site availability independently.

```sh
python3 -B infra/deploy/backup-export.py order --archive "$ARCHIVE" --destination "$PRIVATE_MOUNT" --recipient "$GPG_FINGERPRINT"
```

On a disposable recovery host use a verified local archive and the matching local PostgreSQL image ID, including its `sha256:` prefix.

```sh
DRILL_CONFIRM=1 python3 -B infra/deploy/restore-drill.py order --archive "$ARCHIVE" --image "$IMAGE_ID"
```

The isolated probe compares migration history and object checksums. Separately restore objects, validate application access, reconcile later writes and record actual recovery time and data loss. Obtain approval before any production cutover. Never restore directly over production as a test.
