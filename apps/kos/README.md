# Mumix Kos

One subscription covers one building. Owners manage rates, business settings and reports. Staff manage authorized rental operations. Publish vacant rooms and business contacts only. Private links expose one lease and its billing history.

## Rental lifecycle

Assign occupants and one responsible person to a non-overlapping room lease. Use calendar-based monthly or annual periods and an exclusive end date. Generate each invoice once, including after retries. Record explicit utility and extra charges. Accept verified partial payments up to the balance. Track deposits and refunds separately. Retain complaints and outstanding obligations after termination.

Review a shortened final period before billing. Once issued, record any continuation as a new lease. Never shorten a lease across an issued invoice. See `0013_preserve_invoiced_periods.sql`. Check concurrent issuance, rounding at month end, overpayment denial, refund history and private link isolation.

## Operations and tests

See the [approved decisions](../../PRODUCTS.md) and [VPS runbook](../../infra/README.md). Use `PRODUCT=kos` for targeted commands. Preserve the provisioned slug, original secrets and audited history. Owners can edit business details. Time zone changes are restricted after operational history exists. Expiry restricts writes while retaining authorized historical reads.

Self-registration is disabled by default. After SMTP is configured, an administrator can enable an email-verified 30-day trial for a new email address. Administrator-created accounts do not receive a trial. After expiry, writes are restricted until an administrator applies a paid plan.

PostgreSQL stores the business data. Generate PDF and Excel exports on demand. This product has no file uploads or MinIO. During a maintenance window run `(cd apps/kos && python3 -B infra/ops.py backup)` from the root. Verify the archive and rehearse [recovery](../../infra/deploy/MIGRATION-BACKUPS.md) off production.

Run `bash apps/kos/infra/verify-release.sh` on a disposable host. Verify onboarding, manual activation, role isolation, transaction rollback, session revocation, mobile and desktop flows and both export formats.
