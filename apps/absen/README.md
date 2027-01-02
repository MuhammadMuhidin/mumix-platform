# Mumix Absen

One subscription covers one work site. Owners configure schedules, shifts and location. Employees sign in individually and can see only their own attendance and requests.

## Attendance lifecycle

Check the session, business, current QR and GPS sample at clock-in and clock-out. Use HTTPS and grant browser location access. Use authoritative server time and a schedule snapshot. Reject stale samples, inaccurate locations outside the radius and duplicate events. QR and GPS cannot guarantee physical presence.

Test overnight shifts, concurrent submissions, lateness, overtime and employee isolation. Require owner approval for leave and corrections and retain change history. Exclude payroll, continuous tracking, selfies and special equipment.

## Operations and tests

Self-registration is disabled by default. After SMTP is configured, an administrator can enable an email-verified 30-day trial for a new email address. Administrator-created accounts do not receive a trial. After expiry, writes are restricted until an administrator applies a paid plan.

See the [approved decisions](../../PRODUCTS.md) and [VPS runbook](../../infra/README.md). Use `PRODUCT=absen` for targeted commands. Preserve the provisioned slug, original secrets and audited history. Owners can edit business details. Time zone changes are restricted after operational history exists. Expiry restricts writes while retaining authorized historical reads.

PostgreSQL stores the business data. Generate PDF and Excel exports on demand. This product has no file uploads or MinIO. During a maintenance window run `(cd apps/absen && python3 -B infra/ops.py backup)` from the root. Verify the archive and rehearse [recovery](../../infra/deploy/MIGRATION-BACKUPS.md) off production.

Run `bash apps/absen/infra/verify-release.sh` on a disposable host. Verify onboarding, manual activation, role isolation, transaction rollback, session revocation, mobile and desktop flows and both export formats.
