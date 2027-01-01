# Mumix Resto

One outlet, one owner and one subscription. Mumix administrators manage accounts, plans and activation. They cannot read menus or sales. The owner manages settings, staff and reports and can work as a cashier. Each cashier has an individual account, shared queue and personal transaction history. Deactivation revokes access.

## Ordering

- The administrator assigns a unique permanent slug. Guests enter through a valid active table QR. Tokens rotate and can be printed. Scanning does not establish physical presence. There is no standalone guest catalogue, delivery or table session.
- Owners manage categories, menu items, photos, descriptions, variants, extras, prices and weekly hours, including overnight and 24-hour schedules. Staff can pause orders and mark items unavailable. Keep sold-out items visible. Archive referenced records and retain snapshots.
- An anonymous cart belongs to one outlet and table and expires after 24 hours. Guests can add an optional nickname and notes. Revalidate availability and totals server-side. Clear the cart on success and open the private status and receipt link. Never publish a previous order link or treat a queue number as a credential.
- Staff can create table or takeaway orders and edit pending orders with an audit record. Use the same pricing rules as QR orders. Capture prices, names, options, tax, service charge and rounding settings. Optional charges start disabled. Show the final amount before submission. Keep all amounts in integer rupiah.
- Allocate daily numbers atomically from 001 in outlet local time. Keep a separate permanent ID. Search by number, table or name. The queue polls every five seconds. Sound requires browser interaction.

## Settlement and reporting

Confirm items and availability before taking payment. Acquire an exclusive payment lease. Only its holder may confirm. Release only before accepting funds. If interrupted, reconcile before taking money again. Pending orders expire after the configured interval, normally 30 minutes. Resolve interrupted payments separately. Cancelled and expired orders cannot be paid.

Use one enabled cash or noncash method. Verify payment manually and calculate cash change server-side. Paid orders are final. No edits, cancellation, refunds or deletion. External reimbursements leave reports unchanged. Print digital receipts or 58/80 mm browser receipts. Optional kitchen tickets omit prices and require payment. Reprinting never posts a transaction.

Filter paid sales by period, cashier and method. Reconcile subtotal, tax, service charge and total. Check trends, popular items and busy hours. Exclude outlet discounts, loyalty, inventory, kitchen accounts, shifts and drawer reconciliation.

## Subscription and verification

Paid activation follows manual payment. Renew from the active end date or from reactivation after expiry. Historical owner reads, exports and reprints remain available after expiry. Close cashier operations and the catalogue. Plan comparison prices are display-only.

Email-verified self-registration is disabled by default and can be enabled by a platform admin after SMTP is configured. It creates one outlet with a 30-day trial, not a payment or paid subscription. The owner retains historical read access after expiry; paid renewal starts at the later of the current expiry or payment recording. The admin can disable new registrations without cancelling existing trials. Failed signup email deliveries should be investigated through the existing SMTP operational procedures; no OTPs or credentials should be logged.

Use Next.js, Prisma, PostgreSQL, private MinIO and ClamAV. Enforce role, tenant, object and subscription checks with RLS and tenant foreign keys. Test QR rotation, concurrent checkout, stale carts, payment finality and cross-tenant denial.

From `apps/order`, run `make config` and `make dev` on a disposable host. Open `http://localhost:3140`. Keep `order-dev` and `.local/stack.env` separate from production. From the repository root run `bash apps/order/infra/verify-release.sh` for the release suite. See [operations](../../infra/README.md) for `PRODUCT=order` and [recovery](../../infra/deploy/MIGRATION-BACKUPS.md).
