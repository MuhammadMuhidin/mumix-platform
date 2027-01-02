# Approved product decisions

The owner approved these 40 decisions on 16 December 2026. IDs and option letters are stable. They define acceptance criteria. Verify them against migrations, server authorization, UI and tests before release. See [engineering rules](AGENTS.md) and [platform contracts](infra/deploy/CONSISTENCY.md).

## Mumix Laundry

| ID | Option | Requirement |
| --- | --- | --- |
| L1 | B | Charge by weight or item. |
| L2 | A | One outlet per subscription. |
| L3 | B | Owners and staff have separate permissions. |
| L4 | B | Advance from received to processing, ready for collection and collected, in order. |
| L5 | B | Accept payment at intake or before collection. |
| L6 | A | Give the customer a private, login-free link to one order. |
| L7 | A | Calculate completion time from service duration. |
| L8 | A | Exclude pickup and delivery services. |
| L9 | A | Provide digital and PDF receipts. |
| L10 | A | Retain complaint notes and history. |

The server snapshots active rates, uses whole grams or item counts, rounds each line half-up to rupiah and uses the longest service duration. Record receipts independently of processing status. A proof alone cannot settle a balance. Require full payment before collection. Test retries, invalid transitions, private link isolation and receipts against real orders. Complaints do not trigger automatic compensation.

## Mumix Kos

| ID | Option | Requirement |
| --- | --- | --- |
| K1 | A | One building per subscription. |
| K2 | B | Allow several occupants per room with one responsible person. |
| K3 | B | Support monthly and annual leases. |
| K4 | B | Issue invoices automatically by rental period. |
| K5 | B | Include rent, electricity, water and additional charges. |
| K6 | B | Track optional deposits and their refund history. |
| K7 | B | Accept partial payments up to the outstanding amount. |
| K8 | A | Provide a private, login-free billing and payment portal per lease. |
| K9 | A | Record simple complaints. |
| K10 | A | Publish vacancy information. |
| K11 | B | Separate owner and staff permissions. |
| K12 | A | Limit accounting to rentals. Exclude expense bookkeeping. |

Reject overlapping leases. Anchor periods to the original calendar date, clamp short months and use an exclusive end date. Require review of shortened final periods without automatic proration. Snapshot rates and explicit charges. Test invoice uniqueness after worker restarts, concurrent payments and deposit refunds. Deposits remain separate liabilities. Ending a lease preserves debts and history. Publish only vacancies and business contact details. Exclude resident identities and reservations.

## Mumix Absen

| ID | Option | Requirement |
| --- | --- | --- |
| A1 | A | One site per subscription. |
| A2 | B | Individual employee accounts. |
| A3 | C | Require both QR and GPS validation. |
| A4 | A | Exclude selfies and biometrics. |
| A5 | B | Support fixed schedules and shifts. |
| A6 | A | Record clock-in and clock-out. |
| A7 | A | Calculate lateness automatically. |
| A8 | A | Submit and approve personal, sick and vacation leave. |
| A9 | A | Require approval and an audit trail for corrections. |
| A10 | A | Record overtime duration. |
| A11 | A | Exclude payroll. |
| A12 | A | Use responsive web pages without dedicated hardware. |

Owners configure sites and schedules. Employees access only their own records. Verify session, tenant, rotating 30-second HMAC QR and GPS at the action. Require a sample at most 30 seconds old and distance plus reported uncertainty within the configured 10–1000 m radius. Client timestamps cannot prove authenticity. Use server time and avoid continuous tracking.

Test concurrent and overnight shifts with one arrival and departure per assignment. Use schedule snapshots. Round lateness up and work and overtime down to whole minutes. Preserve before and after values and owner decisions for leave and corrections.

## Shared rules

| ID | Option | Requirement |
| --- | --- | --- |
| S1 | A | Plans offer the same features for different durations. |
| S2 | A | Mumix administrators register customers; an administrator may also enable email-verified self-registration for a 30-day trial. Administrator-created accounts do not receive a trial. |
| S3 | A | Administrators activate subscriptions manually. |
| S4 | A | Preserve historical reads and restrict writes after expiry. |
| S5 | A | Provide PDF and Excel exports. |
| S6 | A | Use independent subdomains. |

Verify onboarding, session revocation, expiry, role isolation, exports and HTTPS for each [product host](README.md). Platform administrators cannot inspect private operations. Owners control settings, rates and financial reports. Restrict staff to authorized operations. Keep uploads, marketplaces, payment gateways, general POS and full HR systems outside these contracts.

Self-registration is disabled by default. A verified new email can create one trial per product; after expiry, existing read-only restrictions apply. Administrators may renew with a paid plan and active trial time remains in the subscription period.
