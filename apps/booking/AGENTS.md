# Mumix Reservasi engineering

Read the [root rules](../../AGENTS.md) and [Reservasi contract](README.md). Limit work to this app and approved integrations. Preserve one branch per tenant, four access classes, historical policies and separate database pools. No impersonation. Derive tenant and amounts server-side. Serialize competing mutations under the tenant lock and append audit and ledger entries.

Run locked installation, lint, typecheck, build, unit, PostgreSQL concurrency and upgrade tests, browser tests, scanner and release checks. Report gaps. Never alter historical migrations or expose real credentials.
