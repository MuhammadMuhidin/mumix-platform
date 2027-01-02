# Mumix Reservasi

One tenant owns a branch, slug and subscription. Publish the reviewed catalogue at `booking.mumix.biz.id/<slug>`. Keep the lowercase slug permanent after publication. Use the standard responsive theme with approved branding and media. Disallow custom executable markup.

## Access and availability

Platform administrators manage accounts, plans, subscription and publication metadata without private bookings, proofs, financial data or impersonation. Owners configure the business, staff, rates and payment reporting. Staff handle authorized bookings, verification, cancellation, rescheduling, refunds, check-in and operational reports. Guests use private links without accounts.

An owner pause stops public requests. Expiry or limited access stops new bookings, configuration and rescheduling while allowing history, private status and existing obligations. Blocking revokes sessions and closes access including status. Keep suspension reasons and history. Never cancel reservations implicitly.

## Self-registration and trial

Self-registration is disabled by default. Enable it on the admin customer page after SMTP and `SMTP_OUTBOX_KEY` are configured. At `/register` a visitor verifies an email code, then sets the business name and password. Tenant, owner, 30-day trial and session are created in one transaction. Each email gets one trial, and disabling the switch stops new accounts without changing existing ones. The generated slug stays editable until publication.

A trial is a self-registered tenant with no subscription. It follows the normal expiry rules. Recording a payment through renewal is labelled `Konversi uji coba` and starts after the remaining trial days.

`register` is reserved. A business already published at `/register` keeps its immutable address and booking page, and self-registration cannot be enabled while it exists.

## Booking lifecycle

1. Choose one service and one facility in its exclusive group. Use fixed duration, buffers, weekly hours and lead times. Evaluate half-open intervals in the business time zone and store UTC. Reject overlapping holds and conflicting blocks. Prevent deactivation of resources or services with active reservations.
2. Collect name and WhatsApp number. Normalize contact details without treating them as credentials. Validate the latest terms, consent and `quoteHash`. Use the same server calculations and tenant lock for guest and operator entries. Snapshot the service, terms, rate, policies and payment instructions. Use integer rupiah and half-up rounding.
3. Reserve capacity atomically. New services support free, on-site, percentage deposit or full advance payment. Use active bank or QRIS instructions. Verify actual funds before confirming. Timely proof holds capacity until review or start. Require rejection reasons. New bookings allow two retries under the configured hold policy. Operators record final on-site balances. Resolve incorrect or duplicate transfers outside the system.
4. Expire unconfirmed current-flow bookings at start. Review outstanding evidence even after expiry. Funds accepted for a closed slot create a refund obligation without reopening the slot. Preserve immutable ledger and audit records.
5. Limit private status links to one reservation. Keep check-in QR separate, free of personal data and usable only by authenticated operators. Validate server time and payment before check-in, except free services. Record no-shows after the grace period or automatically after the end when no conflict remains. The grace period cannot extend the service. Complete eligible paid or free checked-in bookings at the end. Preserve terminal states.

## Changes and legacy records

Guests can cancel eligible unpaid bookings without pending proof. Pending evidence requires approval. Operators handle paid cancellations. Enforce reasons, cutoffs, limits and snapshot policy. Record zero, partial or full refunds. Never promise more than verified funds less prior paid and committed refunds. Mark a refund paid only after returning funds externally.

New rescheduling is operator-controlled. Preserve legacy requests, fixed deposits, pricing, custom answers, shared sessions, automatic assignment and multi-resource snapshots. Explicit conversion must check active bookings and sessions. Keep referenced master data. Never rewrite historical policies.

## Database and release

Use `booking_migrator` for provisioning and migrations only. Separate control, tenant and public pools. Use transaction-local tenant context, forced RLS and narrowly granted public operations. Verify role boundaries and retire `booking_runtime` through the [0018 cutover](../../infra/deploy/MIGRATION-BACKUPS.md#reservasi-cutover).

From the repository root run `bash apps/booking/infra/verify-release.sh` against disposable services. Exercise fresh install and upgrade, rollback, replay, concurrency, private links, payment reconciliation, upload scanning, booking changes and browser flows. Use [VPS operations](../../infra/README.md) with `PRODUCT=booking`.
