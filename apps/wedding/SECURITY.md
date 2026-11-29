# Security baseline

Scope: B2C Wedding Invitation Store, Docker Compose on a single VPS. This is a baseline, not a certification. MFA, backup, restore and disaster recovery are explicitly deferred.

## Controls

- Session tokens are random, hashed in Redis, revoked on logout and invalidated by account version on password reset/deactivation. Role and object ownership are checked at the API.
- Login and guest writes fail closed when rate limiting fails. Public reads can still fall back to PostgreSQL. Enable trusted client IP only behind a reverse proxy that overwrites the header.
- Separate API, database and object storage networks; no public backend ports. Backend co-locates order, invitation and Media API; process-level environment filtering is not a container security boundary. Worker stays isolated from the API network. Two Redis instances: ACL-separated auth/invitation keyspaces in redis-app and an independent persistent redis-queue. Shared app memory is bounded with noeviction; saturation can affect both auth and invitation writes.
- One PostgreSQL cluster, four databases with distinct non-superuser owners and runtime roles. Public database CONNECT is revoked and domain owners are used for migrations; applications use separate non-superuser DML roles. MinIO runtime user has policy limited to wedding-media objects; the bootstrap job alone receives root credentials. Confirm grants and deny access outside the bucket on staging.
- Strong distinct URL-safe secrets, generated for new keys, no production .env in Git. Do not rotate existing database/bootstrap passwords by changing .env alone. Keep the host and Git credentials protected; revoke exposed tokens.
- Application containers run non-root where defined, drop capabilities, restrict process/memory/CPU limits and rotate logs. Tune limits with load tests on VPS.
- Invitation domain schema must match frontend; validate both at backend and BFF. Media ownership remains mandatory. Upload is bounded, limited to one concurrent request per customer per frontend process and four total. Maximum 24 MP photo, 180-second/4096-pixel video; serve processed variants only.
- Existing Next.js CSRF origin checks, same-origin upload restriction, CSP, frame deny, nosniff, referrer and permissions policy. HSTS must be configured at the HTTPS termination proxy.

## Verification and deployment gate

Run typecheck, lint, unit/integration tests, knip, builds and Playwright per AGENTS.md. Run make security for Gitleaks, Semgrep and Trivy dependency/IaC scans. The scanners receive a clean committed source snapshot, not .env. Results require review; HIGH/CRITICAL and detected secrets are blocking by default. Tool images and remote rules must be reviewed, periodically updated and preferably pinned by digest. The GitHub source-security workflow runs the same checks; GitHub branch protection/required checks must be enabled by the repository owner when supported by the account plan.

- `make security-preflight`: ensure the three source scanner images are locally available (pull missing images only). The default Gitleaks, Semgrep and Trivy images use official Docker Hub multi-platform digests. Registry access is still required for missing images and remote rules/databases. Override with `GITLEAKS_IMAGE`, `SEMGREP_IMAGE`, or `TRIVY_IMAGE` only after reviewing the replacement and its digest; for example `GITLEAKS_IMAGE=ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f make security-secret` uses the same published index on GHCR. Pull failures and scanner findings remain blocking. No automatic fallback to an unverified image. DAST remains separate from source scans.
- make security-container: scan running stack images; needs temporary disk for one image archive at a time.
- make security-sbom: CycloneDX SBOM for running images; output stays local, do not commit it.
- SECURITY_DAST_STAGING=1 make security-dast: passive ZAP baseline on an isolated staging stack; warning-only findings need review. Never use active attacks on production. This does not replace authenticated DAST or penetration testing.
- SECURITY_GATE=1 make update: run source checks before build. Do not deploy an unreviewed commit. Automatic application rollback is not implemented; a schema-compatible prior image/commit is required before rollback.
- make security-status: inspect service health and selected recent security events. Current logs are operational event logs, not tamper-evident audit storage.

## Remaining operational requirements

Before declaring production mature, configure the actual reverse proxy/host (HSTS, trusted client IP, TLS, firewall and SSH restrictions); configure WAF/DDoS and bot mitigation with the selected provider; configure external monitoring, alerts and durable audit storage, and define an incident-response procedure. Verify new credential provisioning and all existing data on staging. Per-command Redis ACL, separate MinIO worker credentials, read-only filesystems, image digest pinning, malware scanning, guest moderation/identity, and authenticated DAST require further validation or implementation. Do not infer these are enabled from this document.

Report vulnerabilities privately to the repository owner via an agreed private channel. Do not post credentials or real customer data in issues, screenshots or CI logs.
