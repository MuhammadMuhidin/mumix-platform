# MUMIX Identity — isolated foundation
Keycloak 26.8.2, PostgreSQL 17, independent volumes and network. This draft has no public ingress and no enabled product clients. It does not change existing product authentication. Do not deploy on the production VPS yet.

On an isolated test host run from apps/identity:
- python3 infra/ops.py config
- Resolve the published Keycloak image digest from the registry, review it and set IDENTITY_IMAGE to tag@sha256:digest in .env (0600). Never commit it or copy secrets.
- python3 infra/ops.py build
- IDENTITY_STAGING_APPROVAL=isolated python3 infra/ops.py deploy
- python3 infra/ops.py verify

The bootstrap operator, forced browser MFA flow, recovery, proxy, immutable identity binding, logout and release evidence are subsequent gates. Default required action alone is NOT sufficient proof of mandatory MFA. No public traffic, users, clients, production migration or local-password disablement in this PR. Do not proxy port 9000. Verify image signatures/digests, Keycloak realm schema and Compose on the isolated host before use. Realm startup import does not update an existing realm. Upgrade requires database backup and rehearsed restore; image rollback alone is unsafe.
