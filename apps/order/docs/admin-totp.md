# Order admin TOTP — draft

Only ADMIN can enable it from the account menu. Default OFF. No owner/cashier login change. New installations generate a dedicated ORDER_TOTP_KEY; existing installations must explicitly provision a unique 32-byte hex key in apps/order/.env (0600) before enabling. Do not regenerate it after activation. Keep encrypted backups of the key. Enrollment is session-bound and QR is generated locally. Full sessions are issued only after atomic challenge consumption. Normal password changes preserve the verified state. The database principal and insert trigger fail closed for an unverified admin session.

Operator factor recovery and disposable E2E/integration tests remain required before merge. No production deploy or claim of readiness until CI verifies the stack.
