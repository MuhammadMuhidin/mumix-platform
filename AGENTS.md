# Engineering rules

Read the affected product instructions, code, migrations, tests and configuration first. Report conflicts with approved contracts. Obtain approval before changing business or security rules, adding dependencies, services, operator settings or Make targets, or merging or deploying.

- Keep app directories, lockfiles, build contexts and tests independent. Preserve technical IDs, domains and operator state when display names change. Publish links only for available products.
- Keep databases, credentials, sessions, networks, volumes and Compose identities isolated. Use the Kas security model and real PostgreSQL tests for tenant and role boundaries. Never edit applied migrations, delete volumes or run global cleanup.
- Use the [40 decisions](PRODUCTS.md) for Kos, Laundry and Absen. Share identical behavior through canonical implementations. Use adapters for domain differences. Sync and test every affected copy.
- Keep changes scoped, readable and testable. Remove dead code. Reject silent failures, fake success, incomplete features and security bypasses. Use only synthetic fixtures. Never commit secrets or production data.
- Use concise Indonesian UI copy and English code identifiers and documentation. Preserve accessible keyboard navigation, responsive layouts and clear loading, empty, error and confirmation states. Distinguish historical values from current obligations. Avoid redundant actions and decoration.
- Name the product for targeted operations. Use platform-wide commands only for an intended full rollout. Preserve existing operator interfaces and safeguards.
- Report executed tests, revision, limitations, risks and recovery steps in the PR. Keep one README per app and preserve attribution, acceptance criteria and operational instructions. Keep progress history in Git.
