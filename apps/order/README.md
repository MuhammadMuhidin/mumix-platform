# Mumix Order
Fondasi domain dan database untuk sistem pemesanan QR meja. Belum merupakan aplikasi siap digunakan; belum memiliki UI, API, autentikasi runtime, deployment VPS, atau storage. Jangan mengaktifkan routing domain / deployment sebelum gate produk lengkap.
Kontrak bisnis: [docs/business-process.md](docs/business-process.md). Aturan engineering: [AGENTS.md](AGENTS.md).
## Verifikasi fondasi
Node.js 24 (native TypeScript, tanpa dependency instalasi untuk unit test).
```sh
node --test tests/unit/*.test.ts
```
Uji database pada PostgreSQL 17 kosong dan terisolasi (bukan produksi):
```sh
psql -X -v ON_ERROR_STOP=1 "$TEST_DATABASE_URL" -f prisma/migrations/20261130000000_foundation/migration.sql
psql -X -v ON_ERROR_STOP=1 "$TEST_DATABASE_URL" -f tests/integration/foundation.sql
```
Migrasi ini membutuhkan operator untuk membuat role uji awal. Skrip CI membuat role NOLOGIN pada database sementara. Runtime login dan grants deployment belum diprovisikan. Tidak ada perintah root PRODUCT=order sampai adapter deployment siap.
