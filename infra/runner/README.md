# Platform CI on WSL

Use **Actions → Platform CI → Run workflow** on a trusted revision. The workflow is manual. Select `all` for every application, `shared` for platform contracts, or one [technical product ID](../../README.md). Job labels Cash, Order and Booking correspond to Kas, Resto and Reservasi.

## Host requirements

Use a dedicated non-production WSL Docker daemon and a non-root GitHub Actions listener labelled `self-hosted`. Keep LENOVO online through Finish. On a 7.6 GiB WSL host with 2 GiB swap, use a single listener. Install Git, Docker Engine, Compose, Python, build tools and Chromium system libraries ahead of time. The workflow selects Node 24.24.0 and locked dependencies.

Never attach production secrets, networks or volumes. Run only reviewed code. Keep development stacks off this daemon. Preparation requires no containers, volumes or non-default networks. Cached images may remain. All workers verify the same daemon ID.

| Fixture | Loopback ports |
| --- | --- |
| Landing | 3180 |
| Kas | 3000, 55432, 59000 |
| Resto | 3140 |
| Reservasi | 3151 |
| Kos, Laundry, Absen | 3161, 3171, 3181 |
| Scanners for Kas, Resto, Reservasi and Shared | 53310–53313 |

## Gates and troubleshooting

Preparation checks the host and revision. Each selected app runs its setup, lint, typecheck, unit, production build, integration, browser, security and cleanup steps. Database apps use disposable PostgreSQL fixtures. Reservasi also restores a legacy dump and checks upgrade, rollback, replay and role retirement.

Shared Platform always runs. It checks synchronized code, platform contracts, scripts, scanner images, clean and EICAR probes, and security scans. Finish verifies required results and checks the daemon for leftover resources. A missing, skipped, cancelled or failed required job blocks success. Unselected products may be skipped.

- **Queued.** Check listener availability, labels, WSL and pending workflows. Repository runs are serialized.
- **Preflight or cleanup failure.** Check the local Docker context, daemon ID, occupied ports and resource labels. Inspect interrupted runs before retrying. Never prune unrelated resources.
- **Build or security failure.** Identify the failing stage and package from the logs. Verify digests, dependency versions and release images. Resolve HIGH and CRITICAL findings. Preserve checks and assertions.
- **Retry.** After a fix, select the affected product on the new SHA. Retain the run URL and distinguish partial evidence from an all-product run. Keep manual acceptance, HTTPS checks and recovery drills separate.

The legacy container runner scripts do not dispatch this workflow. Never use the VPS as the CI host. On systems already using the optional user-systemd listener manager, `bash infra/runner/wsl-add-listeners.sh` accepts `start`, `stop`, `restart`, `enable` or `disable` for additional listeners. Wait for active jobs before maintenance. Do not change listener count or autostart during a run.
