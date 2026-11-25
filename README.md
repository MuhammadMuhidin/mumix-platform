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
