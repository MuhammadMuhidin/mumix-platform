# Acceptance criteria — baseline implementation

Foundation docs PR is not the implementation. Use this checklist as release gate, each ID linked to actual tests/PR evidence. All MUST pass or explicitly remain blocked; security/financial critical gaps cannot be waived as production-ready.

| ID | Verifiable requirement |
|---|---|
| AC-01 | ADMIN creates CUSTOMER+tenant, no self-signup/reseller, exactly two account roles; reset/suspend revoke sessions |
| AC-02 | Manual subscription activation, renewal, expiry/suspend semantics; admin cannot change private ledger; no invented pricing |
| AC-03 | Tenant/object/role guards + real PostgreSQL RLS runtime tests; unauthorized cross-tenant reads and writes denied |
| AC-04 | /member/[slug] only, slug syntax/reserved/unique/locked/no reuse enforced incl concurrent collision; no root catch-all |
| AC-05 | Customer records positive exact IDR income/expense/opening; balances reconcile and immutable posted ledger reversal |
| AC-06 | Generic member lifecycle and configurable iuran, tagihan based on schedule, rate snapshot; unpaid period without payments visible |
| AC-07 | Manual and multi-period full payments, allocation totals correct, received date distinct from period, atomic ledger+audit |
| AC-08 | Proof submit token and private scanned storage, pending/approve/reject, concurrency/idempotency; reject no ledger |
| AC-09 | Payment reversal reopens eligible invoices and offsets ledger once; duplicate/retry/failure no financial corruption |
| AC-10 | Public DTO restrictive default, no PII/private files/audit, preview matches public, expiry/suspension hides portal |
| AC-11 | Dashboard/report totals consistent, PDF + CSV filtered authorized export, formula injection prevention |
| AC-12 | Append-only audit, admin metadata audit separated; sensitive logs redacted |
| AC-13 | Auth/session/CSRF/CSP/rate limit/secure upload and ASVS matrix evidence; no unresolved high/critical security findings |
| AC-14 | Mobile+desktop flows visually verified; accessible states, clear Indonesian copy, no invented feature/pricing |
| AC-15 | Reproducible setup with pinned deps, DB migrations empty/upgrade, no production seed secrets, CI gates green |
| AC-16 | Docker Compose VPS deployment smoke, private DB/storage, isolated volumes, no destructive global prune, update/rollback documented/tested |
| AC-17 | Encrypted off-host backup and tested isolated restore including DB/storage, reconciliation; RPO/RTO approved |
| AC-18 | Owner decisions (business-process.md) resolved before relevant production release; privacy notice/retention and MFA decision documented |
| AC-19 | No actual Amarta data/assets/secrets copied; migration-reference mapping and attribution/license review recorded |
| AC-20 | README updated with actual commands and known limits, no claims of unrun tests, independent review before launch |

## Phased delivery
1. Foundation + security/migration (AC-01–04, 13, 15 foundations).
2. Ledger/member/iuran (AC-05–07, 12).
3. Payment/proof/reversal (AC-07–09).
4. Transparency/reports/UI (AC-10–11, 14).
5. Operational/commercial readiness (all applicable AC, 16–20).
Do not mark partial phase as complete product. PR summary includes IDs, changed files, migration/rollback, verification results, blockers and decisions. No merge/deploy without explicit approval.

## Definition of done
Code + migrations + tests + documentation reviewed; no placeholders on critical paths; all acceptance IDs backed by reproducible evidence, no unresolved critical security or integrity defects; owner review and operational recovery proven. Foundation is a durable design contract, not a certification.
