# Full CI on WSL — four independent runner slots

Only one GitHub workflow is active. Shared Contracts runs on the Landing slot; Landing, Order, Booking and Cash then run as independent jobs with their own stage logs and outcomes. Final Verification requires the shared job and every selected product to succeed; unselected products must be skipped. Rerun failed jobs without rebuilding successful products. Runs are manually dispatched and serialized across this repository.

Each slot uses a separate unprivileged Linux account, rootless Docker daemon/socket/data root, checkout, runner service and private caches. The common scanner image/contract is rebuilt and started within each product daemon, never shared between independent jobs. The host ports are reserved as follows: Order app 3140, scanner 53311; Booking app 3151, scanner 53312; Cash app 3000, DB 55432, S3 59000, scanner 53310. Landing uses no published port. All published ports bind loopback; they are not a security boundary between users of the same WSL host.

**Do not run on a production host or a shared Docker Desktop daemon.** A self-hosted runner on a public repo is risky; make the repository private before using this design, run only reviewed revisions, keep the WSL environment dedicated to CI without production credentials, mounts or network access. Rootless isolation reduces privilege but does not equal a separate VM. Disable Windows interop/automount on a dedicated CI distribution and verify private network reachability separately. Do not run untrusted PRs. CI never changes host firewall, Docker services or account permissions.

## Provision once

Requires WSL2 x64 with systemd, cgroup v2, native Docker Engine CLI/Compose and rootless extras (not Docker Desktop), uidmap, slirp4netns, dbus-user-session, curl, Git, Python 3, GNU make, native npm tooling and GitHub runner/Chromium OS dependencies. Review the official Docker rootless setup (https://docs.docker.com/engine/security/rootless/) and resource delegation guidance (https://docs.docker.com/engine/security/rootless/tips/). In particular CPU, memory and PIDs must be delegated to user services. If required, configure systemd's user@.service Delegate=cpu cpuset io memory pids in a host-reviewed drop-in, reload systemd and restart the affected user sessions. Do not modify production services.

Use a dedicated WSL2 distribution; preserve existing configuration and set these entries in its /etc/wsl.conf, then restart **that distribution** from Windows:
```ini
[boot]
systemd=true
[automount]
enabled=false
[interop]
enabled=false
appendWindowsPath=false
```
Install host prerequisites and Chromium dependencies before registration. All three browser suites currently pin Playwright 1.65.1; on a supported Debian/Ubuntu host with npm, an administrator can run `npx --yes playwright@1.65.1 install-deps chromium` after reviewing the package and commands. No sudo or OS installation happens in CI. WSL services alone do not keep an instance alive; keep a WSL client session open while runners must remain available.

From the normal WSL administrator account, authenticate GitHub CLI with repository administration access (`gh auth login` if needed); change repository visibility to private in GitHub before registering. Then use the reviewed branch:
```bash
bash infra/runner/wsl-pool.sh setup
bash infra/runner/wsl-pool.sh status
```
The setup creates only the four dedicated accounts, checks non-overlapping subordinate IDs, installs scoped systemd delegation drop-ins, starts independent rootless daemons, verifies actual CPU/memory/PID limits using a pinned image, and registers one listener per slot. It requests short-lived registration tokens via the authenticated administrator's gh CLI, never passing the gh credential to slot accounts. Existing conflicting or incomplete installations stop for inspection; no automatic removal, broad systemd overrides or global cleanup. The installed host hook checks daemon ownership, empty state and reserved ports before each job's checkout. The workflow additionally rejects public-repository runs; this guard is defense in depth, not protection from untrusted workflows on a public repository.

If setup reports a missing systemd controller on an existing account, review its workloads before restarting only that user service. Existing LENOVO runner must be stopped/removed from this repository after old CI finishes; the new label selectors do not use it. Setup and status fail unless the four names mumix-wsl-landing, mumix-wsl-order, mumix-wsl-booking, mumix-wsl-cash each have exactly one matching online label. After artifact upload and successful resource cleanup, disposable product checkout state is removed; if cleanup fails, preserve it for recovery.

Run Platform CI → all on the PR branch. Review each job and Final Verification. Failed job can be rerun with GitHub's Re-run failed jobs. If a job was interrupted, inspect only its daemon under the matching Linux account; do not prune global resources or remove volumes blindly. Preflight refuses residual containers, volumes or non-default networks, and checks rootless ownership and cgroup delegation. The workflow does not automatically repair unsafe state. Manual acceptance and disaster-recovery drill remain separate.

The following legacy tooling remains local-only and is not a registered workflow.

# CI runner (ephemeral, no build)

**Do not register on a production host until the runtime smoke and independent isolation checks have passed.** Private repository and trusted manually reviewed revisions only. A repository runner can be selected by any workflow with a matching label, so manual dispatch is not a security boundary. Review every workflow and dependency before registration. Never register on public repositories or run untrusted PRs.

One ephemeral runner/job with custom label `mumix-ci-light`, no default labels, no Docker socket, no production mounts or secrets, no inbound ports, no root/sudo in the container. No new host packages. Native dependency tools are installed in the runner image, not the VPS host. Image uses official runner 2.338.2 and Node 24.22.3. The runner is installed from the official Linux x64 release archive at https://github.com/actions/runner/releases/tag/v2.338.2, with the published SHA-256 checked before extraction. The Node and PostgreSQL image indexes remain pinned. GHCR is not used; the Dockerfile is intentionally AMD64-only. The image build checks the actual runner listener version as non-root without network; runtime smoke and registry/release retrieval still require verification on the target environment. Check the GitHub repository runner version compatibility when updating.

## Resource & security

Defaults: 1 vCPU, 3072 MiB memory and no extra swap, 512 PIDs, read-only root, 2560 MiB workspace tmpfs, 256 MiB /tmp, capped logs, 30-minute single-product workflow, 150-minute all-product workflow, 180-minute total listener. Tmpfs consumes memory within the same cgroup: large dependency trees may fail due to memory/space limits. Do not increase limits without assessing production load. PostgreSQL 0.5 CPU/512 MiB is a disposable sidecar in the runner network namespace, listening only on 127.0.0.1. Default total caps 1.5 CPU/3584 MiB. Optional CPU and memory overrides in the host-only .env are bounded (runner 0.5–2.5 CPU/3072–6144 MiB, PostgreSQL 0.25–1 CPU/512–1024 MiB; aggregate at most 3 CPU/7680 MiB). Before startup the host must have at least one spare CPU in its affinity and available RAM of total configured limits plus 1024 MiB. This is a point-in-time check, not a guarantee of production headroom. Swap remains disabled, tmpfs sizes unchanged. MinIO/ClamAV are not provisioned. Fixture passwords are synthetic, never production. CI-specific network and firewall policy are not a full VM isolation guarantee.

The operator must review the existing firewall and create the rules below separately, on an isolated test host first. The scripts do NOT change host firewall settings. These rules are examples for Docker's iptables backend and are not appropriate without review on nftables-native or custom routing installations. Verify other production networks and routes, host IPv4 and IPv6, Docker DNS behavior, egress, and public production endpoints. Only TCP 443 forward is allowed after private ranges are denied; public production URLs may still be reachable. Do not register if any sensitive endpoint is reachable. Docker bridge isolation alone is not sufficient. The runner verifies exact rules and a CI-bridge-only first FORWARD jump to MUMIX-CI-EGRESS. This preserves the relative order of existing Tailscale, Docker and UFW hooks for all non-CI traffic. Egress via tailscale0 is denied. Tailscale/UFW/Docker reloads may reorder rules; recheck before registration and stop the runner if firewall configuration changes during use. It requires an interactive network/revision review confirmation. No host firewall commands are run by CI.

Required rules (run only after review, once; do not flush existing chains):
```bash
sudo iptables -N MUMIX-CI-EGRESS
sudo iptables -A MUMIX-CI-EGRESS -o tailscale0 -j DROP
for cidr in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 224.0.0.0/4; do
  sudo iptables -A MUMIX-CI-EGRESS -d "$cidr" -j DROP
done
sudo iptables -A MUMIX-CI-EGRESS -p tcp --dport 443 -j RETURN
sudo iptables -A MUMIX-CI-EGRESS -j DROP
sudo iptables -I INPUT 1 -i br-mumix-ci -j DROP
sudo iptables -I DOCKER-USER 1 -i br-mumix-ci -j MUMIX-CI-EGRESS
sudo iptables -I FORWARD 1 -i br-mumix-ci -j MUMIX-CI-EGRESS
```

Check rule persistence after host/Docker restart; repeat independent negative reachability probes before registering. Remove only these CI rules when decommissioning, after stopping the stack:
```bash
sudo iptables -D INPUT -i br-mumix-ci -j DROP
sudo iptables -D DOCKER-USER -i br-mumix-ci -j MUMIX-CI-EGRESS
sudo iptables -D FORWARD -i br-mumix-ci -j MUMIX-CI-EGRESS
sudo iptables -F MUMIX-CI-EGRESS
sudo iptables -X MUMIX-CI-EGRESS
```

## Operations

Only two public Make targets:
- `make runner-start`: interactive sudo authentication, local contract tests, resolved Compose validation, firewall verification and explicit operator review. Build the dedicated runner image if missing or its build context fingerprint changed, pull only missing pinned PostgreSQL image, then run the offline smoke check and disposable fixture connectivity checks. Image preparation requests explicit confirmation because host build/pull resources are not constrained by runner runtime caps. The first start after this change rebuilds the old unlabeled runner image once. A fresh one-hour registration token is requested from the GitHub API after image preparation using the host-only PAT; only the short-lived registration token passes via stdin into tmpfs. Recheck firewall before sending it. No firewall edits, no product build or deployment.
- `make runner-stop`: stop and remove only the CI stack, including its disposable fixtures/network. Use a separate terminal for emergency stop; wait for the original start session to exit before starting another. Does not remove images, production resources or firewall rules.

### One-time PAT setup

Create a [fine-grained PAT](https://github.com/settings/personal-access-tokens/new) with resource owner MuhammadMuhidin, only repository mumix-platform, repository Administration: Read and write (required for runner registration), and a limited expiration (90 days recommended). Metadata read is automatic; no additional permissions needed. Administration write is powerful: protect and rotate the PAT.

From the repository root, as the normal VPS operator (not sudo):

```bash
umask 077
touch infra/runner/.env
chmod 600 infra/runner/.env
nano infra/runner/.env
```

Put `GITHUB_PAT=github_pat_YOUR_TOKEN` in that file, without quotes. Optional resource keys may be added (see `.env.example`); missing resource keys retain the previous defaults. For example, append `RUNNER_MEMORY=4096m` to raise only runner memory. Check configured limits without printing the PAT with `python3 -B infra/runner/runner_config.py show`. Edit the file while the runner is stopped; changes apply on the next `make runner-start`. Never commit, print, or share the actual value. The file must be regular, owned by the operator and mode 0600, not a symlink or hardlink. It is ignored by Git and the Docker build context, and Compose explicitly uses /dev/null as its env file. The host helper parses only allowed keys without executing shell code. Only validated CPU/RAM settings are exported to Compose; PAT exchange uses HTTPS without redirects and never passes the PAT to containers. Missing, invalid, expired, or unauthorized PAT fails closed before runner startup; replace the PAT in .env when needed. No new host packages required.

Keep the SSH terminal open. Dispatch Lightweight CI manually for one product or all four sequentially on a trusted revision. All mode reuses existing stages, cleans dependencies/caches and drops each named disposable test database between products. A failed stage marks that product failed and continues after successful cleanup; cleanup failure stops the remaining products. The final result fails unless all products pass. PostgreSQL roles remain shared until final teardown; this is not separate runner isolation per product. The listener limit includes queue wait, so dispatch promptly. One ephemeral runner handles one job; the attached operator session cleans up on exit or interruption. A killed host/operator process may still require manual stop. Use GitHub Actions logs for job results; runner process exit status is not a job result. On cancelled/aborted registration, remove stale GitHub runners manually if necessary.

`docker builder prune -a` removes build cache, not the existing runner image. `docker system prune -a` can remove unused CI images and networks; the next start prepares missing images again. Neither command directly removes host firewall rules. Do not prune during CI or image preparation. Global prune can also remove unused production/rollback images; volumes are not removed by default. Avoid global prune where possible and never prune production volumes. No automatic prune.

For diagnostics only, run `python3 -B infra/runner/test-contract.py` from repository root, or inspect the dedicated stack with `docker compose --env-file /dev/null -f infra/runner/docker-compose.yml ps --all` and `docker compose --env-file /dev/null -f infra/runner/docker-compose.yml logs --tail=100`. The existing full CI workflow is unchanged.

## Actual coverage

Every dispatch checks the shared library and its synced copies once. Booking exercises the PostgreSQL outbox with an injected transport. Cash uses a fresh synthetic outbox encryption key for the database fixtures. These checks send no real email.

Lint, typecheck, unit, dependency audit for each product; Order runs existing SQL contracts using local fixture mode; Booking runs existing DB integration as booking_runtime; Cash runs selected DB-only integration suites plus security suite with actual runtime roles. Full CI remains authoritative for production-engine parity. Cash finance and functional-parity database tests run in Light; their storage-backed cases are separated into finance-storage and functional-parity-storage. Those two suites plus proofs and storage require MinIO/ClamAV and are excluded explicitly. Landing portal output tests require build and are excluded explicitly. Full runtime integration, E2E, source/image security scanners and build are not covered. No active-product integration tests removed or weakened. The lightweight status is not a release gate. Actual per-product execution, dependencies, image digest and build, isolation probes and full service-backed integration still need verification before production use.

References: https://docs.github.com/en/actions/reference/runners/self-hosted-runners ; https://docs.docker.com/engine/storage/tmpfs/ .

## Shared source gates

Every dispatch checks canonical design-system copies and source-only platform contracts (Node base pin consistency, ingress policy, resource/scanner configuration and adjustment, CI change detection). SMTP sync and transport/notification contracts and the mocked runner contracts run in the same Shared Contracts gate once, including a landing-only selection. These checks need neither Docker daemon access nor additional sidecars. Full scanner runtime, Docker Compose-dependent verification, product builds, E2E and image scanning remain outside CI Light.

Logical stage order: Preparation → Shared Contracts → Setup → Lint → Typecheck → Unit Test → Integration Test → Security Audit → Cleanup → Final Verification. All mode keeps one sequential group per product rather than installing every dependency tree at once. Cash database security tests run while their fixture is available. Landing output-dependent tests remain excluded. Single-product and all-product modes use the same guarded cleanup-all path. The runner image rebuilds once because the build context has changed. Remove any obsolete REDIS_CPU and REDIS_MEMORY overrides from the private runner .env before starting. The application stacks are not changed by runner startup.
