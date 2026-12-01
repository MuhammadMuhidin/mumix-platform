# Acceptance — required before production activation

This stack is a foundation and partial implementation, not a deployable backup
replacement. No runtime update hooks, systemd services, automatic deletion,
or production recovery cutover are installed. Do not bypass Booking's existing gate.
Do not merge these draft PRs as a claim of production readiness.

## Required local verification
From a clean top-of-stack checkout on a development host (not a production VPS):

    python3 -m unittest discover -s infra/backup/tests -v

GPG tests use synthetic temporary data and require GnuPG. Unit tests are not
evidence of successful PostgreSQL/MinIO restoration.

## Remaining integration and acceptance blockers

- Wedding: four DB consistency, custom MinIO mc sidecar, persistent Redis app and
  durable queue snapshot/restore (including reconciliation of in-flight jobs).
- All products: server-enforced read-only maintenance, drain/reject every mutation
  and external writer, resume on pre-migration failure, native lock integration,
  active-release verification, disk and CPU/IO controls for live DB processes.
- Cash: preserve current ledger/object reference checks and offsite format,
  existing archive restore compatibility and keys. No silent security downgrade.
- Order/Booking: business invariant and object-reference verification.
- Restore: isolated actual engine fixtures, roles/policies, runtime credentials,
  negative isolation and cleanup tests; no production ports or volumes.
- Migration: real isolated rehearsal, pending/retry after partially applied SQL,
  review-bound destructive policy, exact archive identity. Preserve native guard
  until tested replacement is integrated.
- Scheduler: install service units only after above, persistent lock/defer handling,
  disk preflight and authenticated catalog with pinning, deletion integration,
  durable job status, weekly summary and Telegram dedup.
- Guided recovery: explicit operator decision, compatible image and configuration,
  reconciliation, preserve old volumes, verify health after controlled cutover.

## Required failure injection
Wrong product/key, corrupt/truncated archive, symlink/path traversal, unexpected
volume/container, insufficient disk, interrupted GPG, failed dump, failed restore,
concurrent update/backup, unknown/destructive migration, failing rehearsal, pending
migration retry, stale/missing release, queue reconciliation, Telegram failure,
systemd reboot catch-up, safe retention, rollback schema mismatch.

Run real Docker tests on disposable projects without access to production
secrets; verify application-level invariants and cleanup for all four products.
Run security scans and measure downtime and peak disk/CPU/RAM. Document actual
commands and results; no synthetic success markers. Production activation is a
separate reviewed change after all blockers are closed.
