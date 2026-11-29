# mumix-platform

- [Audit Phase 0](docs/migration/phase-0-audit.md)
- [Konsolidasi Phase 1](docs/migration/phase-1-consolidation.md)
- [Dependensi dan base image Phase 2](docs/migration/phase-2-builds.md)
- [Operasi dan deployment Phase 3](docs/migration/phase-3-operations.md)
- [CI berbasis perubahan Phase 4](docs/migration/phase-4-ci.md)
- [Verifikasi regresi Phase 5](docs/migration/phase-5-regression.md)
- [Inventaris sumber](docs/migration/source-inventory.md)
- [Rencana migrasi, verifikasi, dan rollback](docs/migration/migration-and-rollback.md)

## Produk

| Produk | Direktori | Entry point lokal |
| --- | --- | --- |
| Landing | [`apps/landing`](apps/landing/README.md) | `npm ci`, `npm run build`, dan `npm test` |
| Wedding | [`apps/wedding`](apps/wedding/AGENTS.md) | pnpm per service dan `docker compose --env-file .env.example --profile provision config --quiet` |
| Cash | [`apps/cash`](apps/cash/README.md) | `npm ci`, `npm run build`, dan `make test` |

Jalankan setiap perintah dari direktori produknya dengan toolchain sumber. Gunakan fixture lokal untuk verifikasi. Peralihan production mengikuti persetujuan dan runbook audit.

Gunakan `make help` untuk operasi per produk dari root monorepo. [Panduan operasi](infra/deploy/README.md) · [Konfigurasi Compose](infra/compose/README.md)
