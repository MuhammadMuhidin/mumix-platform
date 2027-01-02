# Mumix Laundry

One subscription covers one outlet. Owners manage services, rates, settings and financial reporting. Staff handle intake, processing and collection. A customer can open a private link for one order without signing in.

## Order lifecycle

Select active services, enter customer details, quantities and notes, and review the server total. Store weight in whole grams and items in whole units. Round each line half-up to rupiah, snapshot the rate and estimate completion from the longest service.

Move from received to processing, ready and collected. Record payment independently and require full settlement before collection. Keep digital and PDF receipts tied to the original transaction. Preserve complaint history. Test duplicate submissions, invalid transitions, unauthorized reads, private receipts and reports. Exclude delivery, receivables and automatic compensation.

## Operations and tests

Self-registration is disabled by default. After SMTP is configured, an administrator can enable an email-verified 30-day trial for a new email address. Administrator-created accounts do not receive a trial. After expiry, writes are restricted until an administrator applies a paid plan.

See the [approved decisions](../../PRODUCTS.md) and [VPS runbook](../../infra/README.md). Use `PRODUCT=laundry` for targeted commands. Preserve the provisioned slug, original secrets and audited history. Owners can edit business details. Time zone changes are restricted after operational history exists. Expiry restricts writes while retaining authorized historical reads.

PostgreSQL stores the business data. Generate PDF and Excel exports on demand. This product has no file uploads or MinIO. During a maintenance window run `(cd apps/laundry && python3 -B infra/ops.py backup)` from the root. Verify the archive and rehearse [recovery](../../infra/deploy/MIGRATION-BACKUPS.md) off production.

Run `bash apps/laundry/infra/verify-release.sh` on a disposable host. Verify onboarding, manual activation, role isolation, transaction rollback, session revocation, mobile and desktop flows and both export formats.
