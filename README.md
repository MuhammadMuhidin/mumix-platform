# MUMIX CASH

Kelola kas bersama dengan mudah dan transparan. Produk independen dalam ekosistem MUMIX, untuk bendahara komunitas, bisnis, kelas, kepanitiaan dan organisasi.

Status: **foundation specification**. Repository ini belum berisi aplikasi runnable, database migration, CI atau deployment. Tidak ada klaim production ready.

## Mulai pengembangan
Baca [AGENTS.md](AGENTS.md) dan seluruh dokumen yang dirujuk. Target implementasi: B2C, akun CUSTOMER dibuat ADMIN, satu kas per CUSTOMER, transparansi publik pada https://cash.mumix.biz.id/member/{slug} (contoh domain target, belum verifikasi DNS).

Dokumen:
- [Proses bisnis](docs/business-process.md)
- [Arsitektur](docs/architecture.md)
- [Keamanan](docs/security.md)
- [Desain database](docs/database-design.md)
- [Referensi migrasi Kas Amarta](docs/migration-reference.md)
- [UI/UX](docs/ui-ux.md)
- [Testing](docs/testing.md)
- [Acceptance criteria](docs/acceptance-criteria.md)

## Instruksi awal untuk Codex
Implementasikan baseline Mumix Cash sesuai AGENTS.md dan semua dokumen, bertahap dalam PR yang dapat direview. Jangan fork Kas Amarta; gunakan referensi commit yang dipin bila dapat diakses. Mulai dengan foundation, authorization, tenant isolation dan migration, lalu ledger dan fitur bisnis, portal transparansi, laporan serta operasi. Buat data sintetis dan test nyata, termasuk concurrency dan akses lintas tenant. Laporkan semua gap/keputusan terbuka; jangan merge/deploy atau menyatakan production ready sebelum gate terpenuhi.

Setelah implementasi, tambahkan prasyarat, .env.example tanpa secret, perintah setup/test/build, migration, bootstrap admin, deploy/update/rollback dan backup/restore yang benar-benar teruji. Jangan menampilkan perintah palsu pada tahap spesifikasi.
# Mumix Cash

Cash management and financial reporting SaaS platform.

Status: Coming Soon — aplikasi belum diimplementasikan.

## Standar deployment

- Repository independen: `mumix-cash`.
- Tetapkan top-level `name: cash` pada docker-compose.yml saat aplikasi dikembangkan; jangan bergantung pada nama direktori clone atau override COMPOSE_PROJECT_NAME.
- Nama frontend `cash-frontend`, backend `cash-backend`, database `cash-postgres` jika diperlukan.
- Hanya frontend bergabung dengan external network `proxy`; backend dan database menggunakan jaringan internal project sendiri.
- NPM: `cash.mumix.biz.id` menuju `cash-frontend:3000` jika menggunakan Next.js; verifikasi port aktual setelah implementasi.
- Secret, volume, database, autentikasi, CI/CD dan make deploy/update independen. Jangan menjalankan prune global atau menggunakan volume aplikasi lain.

Belum ada Docker Compose atau container runtime; standar ini berlaku saat implementasi dimulai.
