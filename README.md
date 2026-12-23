# Mumix Platform

Mumix runs seven independent applications on one VPS. Use the public names in the UI and the IDs below in commands, paths, DNS and Compose. Each app owns its lockfile, image context and tests.

| Application | ID | Public host | HTTP upstream on `proxy` |
| --- | --- | --- | --- |
| [Landing](apps/landing/README.md) | `landing` | www.mumix.biz.id | `landing-frontend:8080` |
| [Mumix Kas](apps/cash/README.md) | `cash` | cash.mumix.biz.id | `cash-frontend:3000` |
| [Mumix Resto](apps/order/README.md) | `order` | order.mumix.biz.id | `order-frontend:3000` |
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

[Platform CI (Ubuntu Native)](infra/runner/README.md) runs manually. A single product also runs Shared Platform. Select `all` for all seven apps. CI evidence belongs to the tested revision. Keep acceptance, production smoke tests and recovery evidence separate.
