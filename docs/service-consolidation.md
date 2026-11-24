# Consolidation target: 10 Compose services

Status: phase 1 implements build optimization only; the remaining topology is a planned migration, not the running stack.

| Target | Current | Boundary |
|---|---|---|
| frontend | web-frontend | Next.js storefront/BFF |
| backend | order-service + invitation-service | Domain modules, separate Prisma ownership initially |
| core | auth-service | Identity, sessions, authorization |
| media | media-service | Media API |
| worker | media-worker | Same immutable image as media, separate process |
| postgres | auth-db, order-db, invitation-db, media-db | One cluster, four logical databases and distinct least-privilege roles |
| redis-app | auth-redis, invitation-redis | ACL-scoped keyspaces, persistence and bounded cache |
| redis-queue | redis | BullMQ, preserve existing queue data |
| minio | minio | Object storage, preserve volume |
| minio-init | minio-init | One-shot provisioning |

## Migration gates (not implemented in phase 1)

1. Rename Compose services, container names and internal endpoints atomically with CI, security scripts and deployment docs; preserve the reverse proxy upstream via a network alias or explicit cutover. Preserve existing volume names and test fresh deploy and update.
2. Merge order and invitation into backend modules with distinct Prisma clients/config and migration histories. Replace internal calls with typed domain interfaces where appropriate; preserve existing HTTP contracts, authorization, token checks and status transitions. Update AGENTS.md only alongside the implemented topology.
3. Introduce a new PostgreSQL volume. Quiesce writers and back up the four databases and role definitions before restoring into a single cluster. Provision separate non-superuser runtime roles, revoke default cross-database CONNECT and public schema creation, test allowed/denied access. Preserve legacy volumes for a verified rollback; never silently initialize a blank replacement.
4. Preserve existing Redis auth and queue persistent volumes; consolidate invitation cache only after auditing every key and command. Use distinct ACL users and key patterns, TTL/capacity limits and noeviction for sessions. Validate session and rate-limit behavior, cache failure handling, BullMQ continuity and unauthorized access. Rotate credentials only through an explicit migration.
5. Run CI, full browser tests, security checks, a staging migration with existing data, and rollback rehearsal. Confirm counts and IDs, login, order/assignment/publish, upload and media processing, RSVP, and old URL compatibility. Benchmark cold/warm/update builds on VPS.

Keep B2C behavior unchanged. Future Mumix Store apps should have isolated domain folders and ownership; do not mix unrelated domain tables or bypass authorization. Do not merge a topology migration until the above gates pass.
