# Shared platform contracts

Keep public names separate from [technical IDs](../../README.md). Product adapters handle domain differences. Change shared sources first, sync every consumer and verify the copies.

## Accounts and UI

- Use product-local authentication and server-side role resolution. Keep administrative, customer and operational privileges distinct. Apply origin, CSRF, throttling, tenant, object and subscription checks before sensitive operations.
- New sessions have a 12-hour absolute lifetime. Use host-only Secure, HttpOnly, SameSite Strict cookies at `/`. Revoke the relevant session on logout. Preserve existing expiry dates and check revocation across devices.
- New password hashes use Argon2id with 64 MiB, three iterations and parallelism one. Verify older encoded parameters. Use confirmed passwords and [single-use recovery](../../packages/shared-smtp/README.md). Preserve role-specific session behavior after password changes. Require customer owners to sign in again when sessions are revoked.
- Bootstrap administrators after migrations. Shared input validates identity and a confirmed 15–128 character password. Whole-platform deployment clears inherited admin credentials. Native automation can use supported `ADMIN_EMAIL` and `ADMIN_PASSWORD` inputs. Preserve legacy usernames where supported. Reset always prompts and ignores inherited passwords.
- Use the [canonical design system](../../design-system/README.md) for navigation, credentials, dialogs and pagination. Keep query filters, page sizes and domain actions in product adapters.

## Data boundaries

Use Kas as the reference. Separate schema ownership, administration, tenant access and limited public operations. Never run the application as the migrator, superuser or an RLS bypass role. Restrict grants and role switching. Keep definer functions narrowly scoped with a safe search path and explicit execution rights.

Set tenant context within a transaction. Require RLS and tenant-aware foreign keys where applicable. Derive prices and balances on the server. Lock competing mutations, enforce idempotency, preserve snapshots and append audit history. Test missing context, cross-tenant denial, pool reuse, concurrency and rollback against real PostgreSQL.

## Release integrity

Use the [operator commands](../README.md). Preserve isolated Compose projects, operator locks, credential files and state. Reject symlinks, unexpected owners, duplicate keys, malformed state and conflicting resource aliases. Do not rewrite existing secrets. Verify release IDs, migration checksums, readiness and pending state before retry or rollback.

The six operators use Node 24.24.0 from the pinned Bookworm build stage with Wolfi OpenSSL 3 libraries. BuildKit mounts npm read-only for installation. Operator images must exclude npm. App runtimes use minimal glibc images. Landing builds on Alpine and serves through Nginx. Check shared image pins with `python3 -B infra/docker/check-node-bases.py` and scan the resulting images.

From the root, verify shared copies with `python3 -B packages/shared-platform/sync.py --check`, `python3 -B packages/shared-smtp/sync.py --check` and `python3 -B design-system/sync-brand.py --check`. Run the release verifier for every touched product before promotion, and keep separate [restore evidence](MIGRATION-BACKUPS.md).
