# Mumix Kas engineering

Follow the [root rules](../../AGENTS.md) and [Kas contract](README.md). Keep the Next.js and TypeScript monolith, Prisma, PostgreSQL, private MinIO and shared scanner. Pin dependencies. Keep one treasurer per fund and two account roles. Self-registration is limited to the approved, administrator-enabled email-verified trial. Exclude resellers and multi-level approval.

- Authorize every session, role, subscription, tenant and object on the server. Keep RLS, exact integer rupiah, atomic settlement, idempotency and immutable ledger reversals. Never accept client balances or invoice totals.
- Reserve permanent slugs under `/member/[slug]`. Allowlist public fields. Separate proof submission from individual disclosure. Member codes confer no authentication. Keep proofs private and administrators outside the ledger.
- Preserve relevant Kas Amarta workflows and attribution. Never import real resident data. Escalate unresolved commercial, legal or financial decisions to the owner.
- Add positive and negative tests. Run the relevant static, browser, PostgreSQL, concurrency, build and security gates. Record smoke tests, recovery evidence and gaps separately. No migration edits, destructive resets or unapproved releases.
