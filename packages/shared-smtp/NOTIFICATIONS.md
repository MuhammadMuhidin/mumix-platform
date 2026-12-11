# Shared system notifications (draft foundation)

This is an intentionally inactive implementation slice. Production recovery and application behavior are unchanged. Do not merge as the completed notification feature.

## Implemented here

- Closed registry of the 21 approved event types, with product restrictions and priorities.
- Deterministic event identity, WIB calendar reminders at 08:00, branded HTML/plain text templates, stable SMTP Message-ID.
- Contract tests using mock SMTP; included in the existing shared SMTP CI test entry point.

## Required before production activation

- Add independent per-product notification outbox migrations and least-privilege grants. Do not reuse customer_password_outbox. Atomically enqueue committed domain events; never send SMTP in a business transaction.
- Add bounded workers with claims, lease expiry, retry (1/5/15 minutes, max four attempts), stale-event cancellation and metadata retention (30 days). SMTP acceptance is not inbox delivery; crashes after SMTP acceptance can duplicate delivery despite stable IDs. Ensure security recovery is prioritized across the shared SMTP account with conservative quotas.
- Resolve recipient from authoritative account IDs, enforce tenant and role isolation, verify current email and event relevance; account deactivation notices are an intentional exception to active-account checks. Do not expose raw transport errors, tokens or private user links.
- Integrate account changes only after successful transition, not on repeated commands. Preserve existing setup/reset/email-change recovery semantics.
- Integrate Order grantSubscription, Booking adminCommand, Cash changeSubscription; distinguish initial activation, active renewal and expired/revoked reactivation from pre-change state. Never infer initial activation from an expired sentinel.
- Wedding: preserve Auth/Order/Invitation service boundaries; use authoritative assignment and confirmed publication/expiry transitions. invitationDeadline is the source of truth; no generic subscription logic.
- Booking: public createBooking only, proof-ready transition, public reschedule/cancellation requests only. Deduplicate by committed entity/revision.
- Cash: proof-ready only after durable storage and successful finalize; respect public role/RLS and never broaden access to customer addresses.
- Reminder scans: authoritative current deadlines, calendar days in WIB, at most once per event/recipient/deadline, cancel stale reminders on renewal, bounded catch-up after outages, no historical backfill.
- Synchronize the shared source into independent build contexts only as each product adapter is connected. No new UI, containers, CPU/RAM changes, environment settings, or real SMTP tests.
- Verify DB integration, duplicate/restart/race scenarios, tenant isolation, recovery regressions and full runtime integration before marking the PR ready.

Audited main: 0d8802d3062b7534a654d978bba65eb276a30e89 (PR #270).
