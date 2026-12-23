# Kas dependency images

Kas uses PostgreSQL 17.12, private MinIO and the [shared scanner](../../../infra/scanner/README.md). Inspect pins in the Dockerfiles and Compose files. Record the built image IDs and package versions. Signed Alpine and Wolfi updates can change between builds.

Run the `cash` job in [Platform CI](../../../infra/runner/README.md). Resolve HIGH and CRITICAL findings before promotion. For existing production volumes, `ops.py` blocks a PostgreSQL or MinIO engine change. Verify a logical restore, object integrity and ledger totals on separate storage before an approved cutover. Keep the previous engines and volumes available for recovery.
