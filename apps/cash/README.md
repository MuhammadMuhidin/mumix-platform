# Mumix Kas

One customer manages one collective fund. Mumix administrators manage accounts, packages and manual subscription activation. The treasurer manages members, dues and cash. Visitors have no account. Kas does not hold funds, process payments or provide general accounting.

## Financial workflow

1. Create the customer and activate a plan. The customer sets a password by email and configures the fund. Alternatively, when an administrator enables self-registration, a verified email can create one 30-day trial. Administrator-created accounts do not receive a trial. Preserve subscription history and restrict writes on expiry. Suspension revokes access.
2. Record an opening balance, income or expense. Use exact integer rupiah and positive transaction amounts. Derive balances from posted entries. Correct mistakes with a linked reversal.
3. Register members with effective dates. Set contribution schedules and generate invoices with rate snapshots. Preserve prior periods when membership or rates change. Prevent duplicate active invoices, including concurrent generation. Show unpaid periods even without payments.
4. Select eligible invoices for one member. A reservation holds invoices without posting money. Record actual receipt date separately from billing period. Require allocations to cover the selected invoices in full. Commit payment, allocations, ledger and audit atomically. A reversal offsets the entry once and reopens eligible invoices.
5. If self-service is enabled, the visitor looks up invoices by member code and optional period. A code is a lookup key only. Upload a JPEG or PNG up to 5 MiB. Validate size, decode, scan and store privately. Confirm submission only after the server acknowledges it. The treasurer verifies actual receipt. Rejected and pending proofs never credit the ledger.
6. Preview the portal before publishing. Use a unique permanent slug under `/member/[slug]`. Never recycle published slugs. Enable proof submission and personal disclosure separately. Keep names, individual balances and receipts private by default. Exclude private files, audit details and internal IDs from public responses. Close the portal on expiry or suspension.
7. Compare dashboard, statement and report totals over the same interval. Restrict PDF and CSV exports to authorized data and guard against spreadsheet formulas.

## Architecture and security

Next.js and TypeScript serve a modular monolith. Prisma migrations define PostgreSQL constraints and RLS. See `src/modules/finance`, `auth`, `transparency`, `report` and `audit` under `src/modules`. Check session, role, subscription, tenant and object server-side. Use separate control, tenant and public pools. The migrator runs only in the operator. Separate administrative metadata from business records.

Use the [shared authentication contract](../../infra/deploy/CONSISTENCY.md), [mail recovery](../../packages/shared-smtp/README.md) and [scanner](../../infra/scanner/README.md). Recheck authorization before returning private files. Test CSRF, origin, rate limits, CSP, malformed uploads, scanner outages, duplicate submissions, conflicting allocations, rollback, cross-tenant denial and expired sessions. Redact secrets and personal data. Record OWASP ASVS Level 2 findings and gaps.

## Development

From `apps/cash` on a disposable host with Node 24 and Docker, run `npm ci`, `make migrate` and `make dev`. Use `npm exec -- playwright install --with-deps chromium` on the test host. Run `make test`, `npm run build` and `npm audit --audit-level=high`. Use synthetic data only.

## Operations

Follow the [VPS guide](../../infra/README.md) with `PRODUCT=cash`. Preserve `apps/cash/.env`, `.state/cash/` inside the app, `cash_postgres_data`, `cash_minio_data` and the original outbox and rate keys. Recover legacy `.state/cash/stack.env` before generating any new configuration. Stop timers and operators before moving state. Keep the same project identity and a private original copy. Never point new engines at existing volumes without a verified [cutover](infra/image-candidates.md).

Self-registration is disabled by default. An administrator may enable it after SMTP and the outbox key are configured; disabling it prevents new requests and completions without affecting existing customers. A trial expires after 30 days unless an administrator applies a paid plan. The reserved trial plan is not available for manual activation or editing.

From `apps/cash`, `make backup` locks deployment and pauses writes to capture PostgreSQL, private objects and ledger reconciliation. Default local archives live in `.state/cash/backups/`. Protect the disk, provision encrypted off-host copies and agree on retention, recovery point and downtime. Preserve keys separately.

On an isolated recovery host, use the verified archive name and matching release. Configure `BACKUP_LOCAL_DIR` for another local source or restore the SFTP, staging and GPG settings for encrypted backups. Run `CASH_PROJECT=cash-restore-drill ARCHIVE="$ARCHIVE" make restore` with an unused project and the verified filename. Check migrations, object checksums, ledger reconciliation, access boundaries and reports. Preserve `RATE_KEY` for real recovery. Reconcile subsequent transactions before any authorized switch.

## Release acceptance

| ID | Verifiable requirement |
|---|---|
| AC-01 | Limit accounts to administrators and treasurers. Revoke sessions on reset or suspension. |
| AC-02 | Verify manual activation, renewal, expiry and suspension. Keep administrators outside the ledger. |
| AC-03 | Test object and role guards with runtime PostgreSQL roles. Reject cross-tenant reads and writes. |
| AC-04 | Reject reserved or duplicate slugs, including concurrent claims. Keep published slugs permanent. |
| AC-05 | Reconcile exact opening, income, expense and reversal entries. |
| AC-06 | Check membership dates, scheduled dues, rate snapshots and periods with no payments. |
| AC-07 | Verify full, bulk and multi-period settlement. Match allocations, receipt dates, ledger and audit. |
| AC-08 | Reject legacy upload codes. Test same-member reservations, scanning, private storage, approval and rejection. |
| AC-09 | Reverse each payment once. Test concurrent retries and failed transactions. |
| AC-10 | Compare public previews with actual responses. Check privacy defaults, expiry and suspension. |
| AC-11 | Match dashboards to filtered PDF and CSV reports. Prevent spreadsheet formula injection. |
| AC-12 | Keep business and administrator audits separate, append-only and redacted. |
| AC-13 | Verify session, CSRF, CSP, rate and upload controls. Resolve HIGH and CRITICAL findings. |
| AC-14 | Test accessible mobile and desktop flows with accurate Indonesian copy. |
| AC-15 | Reproduce locked builds and fresh and upgrade migrations without production secrets. |
| AC-16 | Smoke-test isolated Compose deployment, update and compatible rollback. |
| AC-17 | Restore database and objects in isolation. Reconcile balances and confirm recovery objectives. |
| AC-18 | Record owner approval for privacy, retention, pricing and MFA policy. |
| AC-19 | Retain attribution and license review. Exclude real Amarta data, assets and secrets. |
| AC-20 | Record independent review, current commands, executed tests and remaining risks. |

## Attribution

[Kas Amarta](https://github.com/MuhammadMuhidin/kas-amarta-blok-e/tree/97d14bc09e8a0ed10748dc01bfeccc751e98ec84) informed the user workflows. Kas owns its schema and implementation. Retain the [historical concept mapping](https://github.com/MuhammadMuhidin/mumix-platform/blob/9d1aaa603ebd12165e6b038c41374710428f7012/apps/cash/docs/migration-reference.md) and review licenses before reuse. Never copy resident data, secrets, logos or unreviewed assets.
