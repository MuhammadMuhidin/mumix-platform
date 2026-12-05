# Hardened storage cutover (PostgreSQL 17.12 DHI + SILO)

This release includes staged Compose overlays. Existing installations remain on their legacy volume pair until an explicit maintenance cutover. **Do not set COMPOSE_FILE globally, run a normal update during staging, or reuse a PostgreSQL 16 data directory with PostgreSQL 17.**

## Preconditions

- Successful final Platform CI for the exact release revision; obtain the private image bundle and verify its GitHub artifact digest using `infra/docker/install-postgres-image.py`.
- Verified off-host backup of all databases, roles, and object storage; verify restore on a disposable project. Preserve existing application secrets.
- Reserve enough disk for a separate logical PostgreSQL restore and an offline clone of object storage. PostgreSQL 17 DHI uses `/var/lib/postgresql/17/data`.
- Stop all application writers, background workers and external jobs before taking the final consistent source backup. Keep writes stopped until verified cutover. Do not rotate secrets or delete volumes.
- Restore roles, grants, data, migration history and sequences into the separate external volume `<product>_postgres17_dhi`; clone the stopped original object store into `<product>_silo`. Validate table contents, migration checksums, scoped IAM, references, and object checksums. Wedding has four distinct databases.
- Start the target postgres and minio services using the existing project name and the product's hardened overlay, while application writers remain stopped. Verify restored data and application credentials before opening ingress. The operator must independently verify the backup and restore before this step.

## Normal operations after verified cutover

The root product operators discover the hardened pair from the exact existing volume names and active PostgreSQL/SILO containers. They refuse mixed, staged, missing, wrong-image, wrong-mount or unhealthy targets. They do not create or restore target volumes; that is an explicit maintenance operation. Normal update reuses the verified active pair, never changes the database engine by selecting a different Compose file automatically.

If staging volumes exist but cutover is incomplete, normal mutation is blocked. Resolve the staged maintenance operation first. Read-only Docker inspection is safe. Do not delete existing volume data simply to clear the guard.

## Rollback boundary

Before admitting writes to the new volumes, a verified rollback can stop the target pair and restore the original pair with the legacy model. Keep target volumes offline and securely preserve backup evidence; normal operations deliberately fail closed while a staged target pair exists. After accepting any new writes, rolling back by merely restarting old volumes would lose data. Perform a fresh logical export/reconciliation and a reviewed recovery instead. The application rollback target must remain compatible with the current schema.

This document is not authorization to execute a live cutover. The synthetic CI rehearsal is not proof of the actual customer's backup or restored contents.
