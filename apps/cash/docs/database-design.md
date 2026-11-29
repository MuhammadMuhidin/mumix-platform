# Desain data (DB)

Logical model, bukan migration SQL final. Codex wajib menerjemahkan ke Prisma + SQL migration (RLS/check/composite FK/trigger bila dibutuhkan), kemudian verifikasi pada PostgreSQL nyata. Semua PK opaque UUID atau equivalent; slug tidak menjadi FK. Control plane dan tenant-owned data dibedakan.

| Entitas | Fungsi dan invariant utama |
|---|---|
| users | role ADMIN/CUSTOMER, normalized email unique, password hash, status |
| sessions | token hash unique, user FK, expires/revoked timestamps |
| tenants | immutable ID, customer owner unique, identity, timezone, portal status |
| slug_registry | canonical slug unique, tenant FK, locked_at, tombstone; no reuse |
| plans | configurable product metadata including public description (200 characters), no invented seed price |
| subscriptions | tenant, plan snapshot, starts/ends, revoked; no overlapping effective active grants |
| subscription_events | append-only activation/renewal/revocation, actor/time |
| members | tenant, member_code unique scoped, join/deactivate dates, private attributes |
| categories | tenant, type INCOME/EXPENSE, label, archive |
| ledger_entries | tenant, direction, amount, effective_date, posted_at, category, public description optional, private note, actor, source link, reversal_of |
| contribution_types | tenant, recurrence ONCE/MONTHLY, config |
| contribution_rates | tenant, contribution type, amount, valid-from, nonoverlap |
| invoices | satu tagihan non-void per tenant/member/contribution/period, snapshot nominal, tanggal jatuh tempo, riwayat void |
| payments | tenant/member, amount, received_date, posted_at, method, reference, reversal state derived |
| payment_allocations | tenant/payment/invoice, amount, unique payment+invoice; only one effective settlement per invoice |
| payment_proofs | tenant, scoped member/invoice or invoice set, status PENDING/APPROVED/REJECTED, reviewer, payment link |
| proof_tokens | referensi historis hash unique, tenant, scope, expiry, revocation; penerbitan baru dinonaktifkan |
| attachments | tenant, opaque storage key, kind, size, verified MIME, scan state, ownership link |
| visibility_settings | tenant, default restrictive, field-level explicit public permissions |
| idempotency_records | tenant, operation, key, fingerprint, result reference, unique scope |
| tenant_audit_events | tenant, actor, action, resource, safe before/after, timestamp, request ID |
| admin_audit_events | platform events only, no private tenant ledger details |

## DB-01 Relational constraints
Every tenant-owned row tenant_id NOT NULL. Parent has unique (tenant_id,id); child FK (tenant_id,parent_id) to that key, including allocations/proofs/ledger references. Add indexes matching tenant + date/order/status; unique constraints must include tenant except globally unique slug and identity keys. Soft archive instead of deleting referenced member/category/type. Prevent cascading deletion of ledger, allocation, audit. Slug canonical CHECK (ASCII lowercase 3–50, hyphen separated); reserved registry or protected service, unique at database; use case-canonical stored values; transaction handles races. Retired slug never freed; draft reservations may be retained as tombstones by conservative default. Enforce state transitions/immutable locked slug via constrained write paths and DB guard where feasible.

## DB-02 Monetary rules
IDR only: BIGINT integer rupiah or NUMERIC(...,0) with explicit bound, no floating point, amount >0, reject decimals and out-of-range. JSON serialize money as decimal strings, parse strictly; format rupiah without lossy Number conversion. Date fields as DATE for effective/period date, TIMESTAMPTZ UTC for events; business timezone configurable with Asia/Jakarta default. Compute month boundaries using business timezone, not UTC slicing. Avoid balance stored as editable field.
Ledger row direction INCOME/EXPENSE and source type OPENING/DIRECT/PAYMENT/REVERSAL; unique payment source for posted income, unique reversal_of, original+reversal same tenant/opposite direction/same amount, one opening per tenant. Reversal references original and optional reason, cannot chain reversal-of-reversal. Append-only via runtime permissions/triggers as applicable; corrections recorded not overwritten. Historical dates may be allowed, audit actual posting time.

## DB-03 Atomic settlement
Within single DB transaction: verify actor/tenant/status and entitlement, lock affected invoices in stable order, check unpaid and proof pending if applicable, validate member/nominal from snapshot, reserve idempotency record, insert payment, allocations, exactly one ledger income, proof status, audit, commit. On failure rollback. Use DB constraints/locks to prevent concurrent effective settlement; e.g. separate active settlement relation unique invoice, retained historical allocations; reversal deletes active settlement relation only and adds immutable reversal event + ledger reversal, not historical allocations. Validate sums across rows in service transaction and DB constraint trigger if appropriate; test failure at each stage. Same request key + same fingerprint replays result, different fingerprint conflict; retain keys sufficiently for retry and business uniqueness permanently. Never rely only on idempotency to prevent duplicate payment.
Proof reject logs reason without payment. Manual payment with pending proof does not silently approve proof; customer resolves conflict explicitly. Payment across periods records cash on receipt date, invoices on their own due dates.

## DB-04 Reporting invariants
Balance at cutoff = sum signed posted ledger through effective date. Period opening balance = prior cumulative signed sum; closing = opening + income - expense. Reversal included in its effective period (not rewriting prior history). Tunggakan = nonvoid unpaid invoices due before as-of date with membership/rate snapshot. Report generated from consistent read snapshot and same calculation service for UI/PDF/CSV/public projection; include as-of timestamp, timezone, filters and privacy mode. Tests for zero-payment period and historical reversal. Do not derive active members or billed periods from payment rows alone.

## DB-05 Migration/restore
Versioned migrations, no db push or destructive reset production. Validate against empty and prior schema, include backup/restore and forward-fix plan; no rollback that discards posted transactions. Seed only synthetic data, no real names/addresses or credentials. Runtime least privilege and RLS from first tenant migration. Document ERD/actual DDL once implemented, reconciliation query to detect mismatched ledger and allocations; fail release on discrepancy.
