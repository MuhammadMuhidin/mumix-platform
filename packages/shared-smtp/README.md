# Account email and recovery

All six business apps use shared mail code with separate PostgreSQL outboxes and encryption keys. Use the [VPS runbook](../../infra/README.md) for a full installation.

## Configuration

From the root run `make smtp-config` for standalone setup. Use the 16-character Google App Password for `cs.mumix@gmail.com`. The configured transport requires STARTTLS on `smtp.gmail.com:587`. Secure `.env.smtp` and each `.env.smtp.<id>` at 0600. Restore missing keys from the original backup. Rotating keys can strand pending mail.

Use `make smtp-verify` for a host check or `make smtp-verify PRODUCT=booking` for a running product. Check DNS, egress, TLS and authentication before diagnosing inbox delivery. Never print credentials, private links or message bodies.

## Recovery lifecycle

- Generate 256-bit random tokens. Store SHA-256 hashes and carry tokens in URL fragments. Initial setup lasts 24 hours. Password resets and email confirmations last 30 minutes.
- Revoke prior tokens and enqueue the new job in one transaction. Bind AES-256-GCM payloads to product, account, email, job, purpose and expiry. Recheck the recipient before sending.
- Use a generic public response. Limit issuance to 30 requests per IP per 15 minutes and four per address per hour. Enforce a 60-second reissue delay. Limit consumption to 30 per IP and ten per account per 15 minutes.
- Validate before expensive hashing. Lock and recheck account identity, current hash, token and eligibility before committing. Consume once and revoke sessions as required. Email confirmation preserves the password hash.
- Clear encrypted payloads on consumption, revocation or terminal status. Allow for a message already in transit to contain an invalidated link. Workers claim rows with `SKIP LOCKED` and a two-minute lease. Send outside the transaction.

After changes run `python3 -B packages/shared-smtp/sync.py`, repeat with `--check`, then run `node --test packages/shared-smtp/index.test.mjs` and the affected PostgreSQL suites. See [notifications](NOTIFICATIONS.md), [OWASP recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) and [Nodemailer SMTP](https://nodemailer.com/smtp).
