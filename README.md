# Mumix Platform

Mumix runs seven independent applications on one VPS. Use the public names in the UI and the IDs below in commands, paths, DNS and Compose. Each app owns its lockfile, image context and tests.

| Application | ID | Public host | HTTP upstream on `proxy` |
| --- | --- | --- | --- |
| [Landing](apps/landing/README.md) | `landing` | www.mumix.biz.id | `landing-frontend:8080` |
| [Mumix Kas](apps/cash/README.md) | `cash` | kas.mumix.biz.id | `cash-frontend:3000` |
| [Mumix Resto](apps/order/README.md) | `order` | resto.mumix.biz.id | `order-frontend:3000` |
| [Mumix Reservasi](apps/booking/README.md) | `booking` | booking.mumix.biz.id | `booking-frontend:3000` |
| [Mumix Kos](apps/kos/README.md) | `kos` | kos.mumix.biz.id | `kos-frontend:3000` |
| [Mumix Laundry](apps/laundry/README.md) | `laundry` | laundry.mumix.biz.id | `laundry-frontend:3000` |
| [Mumix Absen](apps/absen/README.md) | `absen` | absen.mumix.biz.id | `absen-frontend:3000` |

## First installation

Read the [VPS runbook](infra/README.md) first. On a clean server, use an interactive terminal in the repository root. All three commands below target the entire platform.

```sh
make config
make deploy
make verify
```

Connect the reverse proxy to `proxy`, configure the hosts above and verify TLS with `make verify VERIFY_PUBLIC=1`. Check the six product hosts before directing visitors to Landing. DNS, certificates, public access and restore drills require separate verification.

For an existing installation, preserve the original secrets, state and volumes. Follow the [migration and recovery guide](infra/deploy/MIGRATION-BACKUPS.md) before `make update PRODUCT=cash` or `make update PRODUCT=all`.

## Development and review

Read the [engineering rules](AGENTS.md), [business decisions](PRODUCTS.md) and [shared contracts](infra/deploy/CONSISTENCY.md). Product READMEs cover domain rules and test commands. Shared code is copied into isolated builds by the [design system](design-system/README.md) and [mail](packages/shared-smtp/README.md) sync scripts.

Run the release verifier for order, booking, kos, laundry or absen (`apps/<product>/infra/verify-release.sh`) on a disposable host before promotion; keep acceptance, production smoke tests and recovery evidence separate.

### Full local CI

On a **disposable, exclusively used Docker host**, commit the revision to test and run `make ci-full-local` from the repository root. The gate requires Node 24, npm, Python 3, Git, make, curl, flock, Docker with Compose, Chromium system libraries and network access to package registries, browser downloads and security databases. It installs the pinned Playwright Chromium browser. Product verifiers create synthetic credentials and isolated databases. No production credentials are needed. Ports used by the product verifiers must be free.

The gate installs each independent lockfile, checks shared copies, lint and typecheck, runs unit tests with raw V8 coverage, builds and tests Landing and Cash, runs each remaining product's release verifier (including PostgreSQL integration, E2E, image builds and scans), and scans shared source. Each stage is fail-fast; `PASS`, `FAIL` or `NOT_RUN`, duration and private log paths are printed. Artifacts, including raw coverage, Playwright failure reports and Cash security reports, are under `.local/ci-full-local/`. The repository does not define a standalone format-check script; lint and `git diff --check` are run rather than introducing a new formatter.

For an independent product gate, run `make ci-landing-local`, `make ci-cash-local`, `make ci-order-local`, `make ci-booking-local`, `make ci-kos-local`, `make ci-laundry-local`, or `make ci-absen-local`. Each uses the same product stage, product lint, typecheck and unit checks as the full gate, plus the same shared checks and security scan; unrelated product stages do not run. Cash's lockfile is also installed as the shared pinned Playwright browser tooling. Product gates use the same isolation, lock, cleanup and artifact location as the full gate. A product pass is not a full-platform pass; run `make ci-full-local` for the whole revision before merging.

The native verifiers use fixed `cash-dev`, `order-dev` and `shared-dev` project names. The gate refuses pre-existing containers, networks and non-CI volumes for those projects. Each run uses fresh, uniquely named synthetic volumes and retains them after stopping its containers; it never adopts retained volumes. Do not use a production or shared Docker daemon. An interrupted or failed cleanup requires manual inspection before retrying. There are no skip switches: a missing prerequisite or failed stage is not a release pass. Network-backed audits cannot be treated as offline scans. Production acceptance, restore drills and deployment verification remain separate.

The gate passes Docker configuration (`DOCKER_HOST`, `DOCKER_CONTEXT`, `DOCKER_CONFIG`, `XDG_RUNTIME_DIR`), proxy variables (`HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`), `CHROMIUM_PATH`, `FONTCONFIG_FILE`, `FONTCONFIG_PATH` and runtime/tool paths when set; other environment variables are not passed into the test stages. The `Full local CI` GitHub workflow runs only when manually dispatched on a selected branch; it does not run automatically for pull requests or merge queues. Repository administrators should review any required status checks: a manual run may not satisfy pull request or merge queue requirements. Run the command locally on the exact revision before every merge to `origin/main`.
