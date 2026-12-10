# CI runner (ephemeral, no build)

**Do not register on a production host until the runtime smoke and independent isolation checks have passed.** Private repository and trusted manually reviewed revisions only. A repository runner can be selected by any workflow with a matching label, so manual dispatch is not a security boundary. Review every workflow and dependency before registration. Never register on public repositories or run untrusted PRs.

One ephemeral runner/job with custom label `mumix-ci-light`, no default labels, no Docker socket, no production mounts or secrets, no inbound ports, no root/sudo in the container. No new host packages. FFmpeg/ffprobe and native dependency tools are installed in the runner image for Wedding/media tests, not the VPS host. Image uses official runner 2.338.2 and Node 24.22.3, pnpm 11.25.0. The runner is installed from the official Linux x64 release archive at https://github.com/actions/runner/releases/tag/v2.338.2, with the published SHA-256 checked before extraction. The Node, PostgreSQL and Redis image indexes remain pinned. GHCR is not used; the Dockerfile is intentionally AMD64-only. The image build checks the actual runner listener version as non-root without network; runtime smoke and registry/release retrieval still require verification on the target environment. Check the GitHub repository runner version compatibility when updating.

## Resource & security

1 vCPU, 3072 MiB memory and no extra swap, 512 PIDs, read-only root, 2560 MiB workspace tmpfs, 256 MiB /tmp, capped logs, 30-minute workflow, 60-minute total listener. Tmpfs consumes memory within the same cgroup: large dependency trees (especially Wedding) may fail due to memory/space limits. Do not increase limits without assessing production load. PostgreSQL 0.5 CPU/512 MiB and Redis 0.1 CPU/128 MiB are disposable sidecars in the runner network namespace, listening only on 127.0.0.1. Total caps 1.6 CPU/3712 MiB. MinIO/ClamAV are not provisioned. Fixture passwords are synthetic, never production. CI-specific network and firewall policy are not a full VM isolation guarantee.

The operator must review the existing firewall and create the rules below separately, on an isolated test host first. The scripts do NOT change host firewall settings. These rules are examples for Docker's iptables backend and are not appropriate without review on nftables-native or custom routing installations. Verify other production networks and routes, host IPv4 and IPv6, Docker DNS behavior, egress, and public production endpoints. Only TCP 443 forward is allowed after private ranges are denied; public production URLs may still be reachable. Do not register if any sensitive endpoint is reachable. Docker bridge isolation alone is not sufficient. The runner verifies exact rules and a CI-bridge-only first FORWARD jump to MUMIX-CI-EGRESS. This preserves the relative order of existing Tailscale, Docker and UFW hooks for all non-CI traffic. Egress via tailscale0 is denied. Tailscale/UFW/Docker reloads may reorder rules; recheck before registration and stop the runner if firewall configuration changes during use. It requires explicit RUNNER_NETWORK_REVIEWED=1. No host firewall commands are run by CI.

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

Check rule persistence after host/Docker restart; rerun preflight and negative reachability probes. Remove only these CI rules when decommissioning, after stopping the stack:
```bash
sudo iptables -D INPUT -i br-mumix-ci -j DROP
sudo iptables -D DOCKER-USER -i br-mumix-ci -j MUMIX-CI-EGRESS
sudo iptables -D FORWARD -i br-mumix-ci -j MUMIX-CI-EGRESS
sudo iptables -F MUMIX-CI-EGRESS
sudo iptables -X MUMIX-CI-EGRESS
```

## Operations (after approval)
- `make runner-test` runs the local contract tests and shell syntax without Docker.
- `make runner-config` runs the same tests and validates resolved Compose; limits fixed, no .env.
- `make runner-deploy` builds only the dedicated runner image and pulls fixture images, not products. No start.
- `make runner-smoke` checks the image without networking or registration, with the same runner limits.
- `RUNNER_NETWORK_REVIEWED=1 make runner-preflight` validates resolved Compose config, firewall contract, and fixture connectivity without registering; it removes its local stack when finished. `runner-start` repeats the config and fixture checks. These checks do not establish that public production endpoints cannot be accessed. Independently verify routing and negative reachability before use.
- Image builds and pulls during deploy/update are not subject to runner runtime caps. Prefer building away from production; if testing on the VPS, review available memory/disk and run only at a safe time. No job executes Docker builds.
- `RUNNER_NETWORK_REVIEWED=1 make runner-start` asks for a fresh registration token from repository Settings → Actions → Runners → New self-hosted runner → Linux x64. Token passes via stdin into tmpfs, never persistent host env. Check logs and GitHub runner online status.
- Dispatch Lightweight CI manually for one trusted product/revision. Keep the SSH terminal running `runner-start` open. One ephemeral runner handles one job then exits; the attached operator script removes its stack and fixtures on normal exit or interruption. `runner-stop` in a separate terminal remains available for emergency stop. A killed host/operator process can still require manual cleanup. No automatic registration credential is stored.
- `make runner-status`, `make runner-logs`, `make runner-stop` (removes CI container and network, not product resources). `make runner-update` rebuilds runner image, `make runner-remove` removes local stack. On cancelled/aborted registration remove stale runner from GitHub settings manually; ephemeral offline runner eventually expires. Runner logs are streamed to the attached operator terminal; use GitHub workflow logs for job results and diagnostics (runner exit code is not the job result). Export any additional logs before cleanup. No global prune.
- A new workflow must exist on the repository default branch before manual dispatch is available. Until then do not register this runner for arbitrary workflows.
- No automatic dispatch, no deployment, no merge. Existing full CI remains unchanged.

## Actual coverage

Lint, typecheck, unit, dependency audit for each product; Wedding runs sequential services (three PGlite suites plus auth with local PostgreSQL/Redis); Order runs existing SQL contracts using local fixture mode; Booking runs existing DB integration as booking_runtime; Cash runs selected DB-only integration suites plus security suite with actual runtime roles. Wedding's PostgreSQL fixture uses 17.12, not production 16.16; full CI remains authoritative for production-engine parity. Cash finance, functional-parity, proofs and storage integration suites require storage/scanner and are excluded explicitly. Landing portal output tests require build and are excluded explicitly. Full runtime integration, E2E, source/image security scanners and build are not covered. No existing tests removed or weakened. The lightweight status is not a release gate. Actual per-product execution, dependencies, image digest and build, isolation probes and full service-backed integration still need verification before production use.

References: https://docs.github.com/en/actions/reference/runners/self-hosted-runners ; https://docs.docker.com/engine/storage/tmpfs/ .
