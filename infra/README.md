# VPS operations

Use the repository root and one trusted operator account for the lifetime of the deployment. Docker access grants host-level privileges. Run release verification on a disposable host, never production.

## First installation

Use this procedure only for an empty installation. If volumes, release records or prior credentials exist, recover the original checkout configuration and follow [migration and recovery](deploy/MIGRATION-BACKUPS.md).

1. Prepare Linux, Bash, Git, GNU Make, Python 3.11+, curl, `flock`, Docker Engine, BuildKit and Docker Compose v2.24.4 or newer. Give the operator access to the local Docker daemon. Use a private, persistent checkout. Landing needs permission to create its lock in `/run/lock`. Ensure registry access, working DNS and outbound SMTP on TCP 587. Reserve disk for builds, database growth, scanner signatures and backups.
2. Check Docker capacity. The initial plan reserves 35% of Docker-visible RAM and 20% of CPU, and needs about 11 GiB RAM and 4 logical CPUs. These are aggregate container limits, not reservations or a performance guarantee. On a 4-thread host with 16,112,726,016 bytes of Docker-visible RAM, a new full installation assigns 3.2 vCPU and 9,984 MiB in total: the scanner receives 1 vCPU and 3,264 MiB, while other services receive 0.13–0.14 vCPU each. The low CPU limits can cause throttling, slow startup, healthcheck failures and upload timeouts; two physical cores with hyperthreading are not equivalent to four physical cores. Load-test and monitor CPU throttling, latency, memory, OOM events and scanner health before production; use a larger host if necessary. Builds, the proxy and other workloads need the remaining capacity, and existing limits may require more. Configuration rejects totals above Docker capacity and warns when existing limits exceed the reserve targets. `make resource-adjust` uses different usage-based floors; review its resulting aggregate limits and capacity separately before applying it.
3. Prepare a sales WhatsApp number in international digits, a 16-character Google App Password for `cs.mumix@gmail.com` and an administrator email and unique password for each business app. Use an interactive terminal. Keep secrets out of shell history and Git.

```sh
git clone --branch main https://github.com/MuhammadMuhidin/mumix-platform.git
cd mumix-platform
git status --short --branch
git rev-parse HEAD
python3 --version
docker compose version
docker buildx version
docker info --format '{{.NCPU}} CPUs, {{.MemTotal}} bytes RAM'
df -h .
make config
```

Authenticate with approved GitHub access if required. Stop on any error. Verify the revision against the reviewed release. Clear unrelated Compose, product, recovery and release overrides before running Make.

`make config` creates the external `proxy` network if missing, prompts for missing sales and SMTP settings, initializes independent product credentials and assigns resource limits. Preserve `apps/<id>/.env`, `infra/scanner/.env`, root `.env.smtp`, six `.env.smtp.<id>` files and `apps/<id>/.state/<id>/`. Keep secret files at 0600 and private directories at 0700. Back them up securely before rollout. Never regenerate missing keys for an existing installation.

```sh
make deploy
make verify
```

Deployment validates configuration, checks or starts the [scanner](scanner/README.md), then processes Landing, Resto, Reservasi, Kas, Kos, Laundry and Absen. Enter each administrator email and type the password twice when prompted. Use 15–128 characters. Landing has no admin. Verification checks the scanner, all apps and SMTP authentication. SMTP acceptance and inbox delivery require separate checks.

## Public access

Configure DNS for the [seven hosts and upstreams](../README.md). Point each A record to the VPS and use AAAA only if IPv6 works. Attach the existing reverse proxy to the external Docker network `proxy`. For a Compose-managed proxy, persist that network in its own Compose configuration. Preserve its other networks.

In Nginx Proxy Manager, use HTTP internally with the exact frontend name and port in the table. Terminate TLS at the proxy, forward the original host and HTTPS scheme, and replace untrusted client forwarding headers. Expose only the required ingress and restricted administrative access. Keep databases, storage, ClamAV and frontend ports private. Verify each product before publishing the catalogue.

```sh
make verify PRODUCT=cash VERIFY_PUBLIC=1
make verify VERIFY_PUBLIC=1
```

Public probes require HTTPS 200 without redirects on the homepage and health route. Landing uses `/healthz`. Business apps use `/api/health/ready` with product-specific JSON. Check login, recovery, mail, private uploads where applicable and a real browser session before launch.

## Routine operations

Replace `cash` with a [technical ID](../README.md). Run product commands one at a time. The three whole-platform commands above accept `PRODUCT=all` or no selector. Updates require an explicit selector.

| Command | Purpose |
| --- | --- |
| `make status PRODUCT=cash` | Inspect services. |
| `make logs PRODUCT=cash` | Inspect recent logs. Redact sensitive output. |
| `make images PRODUCT=cash` | Check image tags and IDs. |
| `make config PRODUCT=cash` | Initialize or validate one product. Prepare SMTP and scanner separately when needed. |
| `make build PRODUCT=cash` | Build without rolling out. |
| `make admin PRODUCT=cash` | Bootstrap a missing administrator. |
| `make reset-password PRODUCT=cash` | Reset an existing admin interactively and revoke sessions. |
| `make update PRODUCT=cash` | Fast-forward a clean main checkout and update one product. |
| `make update PRODUCT=all` | Pull once, then update in order. Stop at the first failure. |
| `make restart PRODUCT=cash` | Restart the application under release guards. |
| `make rollback PRODUCT=cash` | Use a verified previous image only with compatible schema. Landing requires `ROLLBACK_IMAGE`. |
| `make resources PRODUCT=cash` | Apply configured runtime resource limits without migration. |

Before changing limits, review `RESOURCE_ADJUST_DRY_RUN=1 make resource-adjust`. Schedule `make resource-adjust` in a quiet window. Check active usage, headroom, swap, OOM events and health afterward. Preserve the original configuration. Avoid memory reductions near working-set size.

## Diagnostics

```sh
python3 -B infra/deploy/doctor.py all --public --strict
python3 -B infra/deploy/platform-audit.py release-status all
python3 -B infra/deploy/platform-audit.py backup-status all
python3 -B infra/deploy/platform-audit.py backup-verify all
python3 -B infra/deploy/database-security.py cash
```

Check restart counts, filesystem capacity, memory, exposed ports, image IDs, schema and backup age. Investigate warnings and missing evidence. For release tag cleanup, `python3 -B infra/deploy/cleanup.py all` previews candidates. Review ownership, running and stopped containers and rollback references before any supported per-product `--apply`. Never prune globally.

See [shared contracts](deploy/CONSISTENCY.md), [SMTP](../packages/shared-smtp/README.md), [public search and icon requirements](deploy/SEO.md) and [backup and recovery](deploy/MIGRATION-BACKUPS.md).
