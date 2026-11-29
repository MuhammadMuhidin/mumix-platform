# AGENTS.md — Mumix Cash

Instruksi berlaku untuk `apps/cash`. Bahasa UI dan dokumentasi: Indonesia; identifier kode: Inggris. MUST/WAJIB adalah syarat, bukan saran. Jangan mengklaim fitur atau pengujian selesai tanpa bukti.

## Misi dan batas
Mumix Cash adalah SaaS B2C pencatatan kas kolektif untuk bendahara berbagai organisasi/bisnis, bukan bank, dompet digital, payment gateway, POS atau akuntansi penuh. Admin MUMIX mengelola akun dan langganan, CUSTOMER (bendahara) mengelola kasnya. Pengunjung bukan role akun. Tidak ada reseller, registrasi mandiri, atau persetujuan bertingkat. Satu CUSTOMER = satu kas pada baseline. Jangan memodifikasi repository lain atau mengimpor data asli Kas Amarta.

## Wajib baca sebelum mengubah kode
- [Proses bisnis](docs/business-process.md) — role, alur, state, aturan uang.
- [Arsitektur](docs/architecture.md) — boundary, stack, routing, operasi.
- [Keamanan](docs/security.md) — threat model, guard, privacy, release gate.
- [Desain data](docs/database-design.md) — invariant dan constraint.
- [Atribusi dan batas penggunaan referensi](docs/migration-reference.md) — provenance dan lisensi.
- [UI/UX](docs/ui-ux.md) — pengalaman publik/admin/pelanggan.
- [Testing](docs/testing.md) — bukti pengujian dan CI.
- [Acceptance criteria](docs/acceptance-criteria.md) — definition of done.

Dokumen saling melengkapi; keamanan dan invariant finansial tidak boleh dilonggarkan untuk mengejar fitur. Bila bertentangan, jangan diam-diam memilih: catat konflik dan ajukan keputusan pemilik. Kebijakan yang belum diputuskan tercatat di proses bisnis; gunakan default aman yang ditandai, jangan mengarang harga, domain lain, kredensial, atau kontrak komersial.

## Aturan engineering
- Modular monolith Next.js/TypeScript, PostgreSQL/Prisma, private object storage S3-compatible (MinIO), Docker Compose satu VPS. Pilih versi stabil kompatibel, pin lockfile dan image; verifikasi dukungan/security advisories ketika implementasi. Jangan tambah microservices, Redis atau layanan lain tanpa kebutuhan terukur.
- Public transparency: /member/[slug], tidak ada root catch-all. Slug unik global, reserved names, immutable setelah publikasi, tidak dialokasikan ulang.
- Deny by default: guard session, role, tenant, subscription, object; RLS PostgreSQL defense in depth. Jangan percaya tenant ID, role, saldo atau nominal tagihan dari client.
- Semua uang IDR integer rupiah secara eksak; ledger append-only dengan reversal, transaksi database atomik, constraint, idempotency; tidak boleh double posting.
- Pertahankan Kas Amarta sebagai baseline alur pengguna yang relevan; generalisasi anggota/iuran tanpa ketergantungan perumahan. Jangan menambah langkah administratif tanpa kebutuhan terukur.
- Public DTO allowlist, noindex bukan authorization. Pengiriman bukti mandiri dan publikasi nama/status/kuitansi individual merupakan dua opt-in terpisah; tidak ada penerbitan kode unggah; kode anggota bukan autentikasi. Bukti pembayaran privat; upload publik tidak membuat transaksi. Admin aplikasi tidak berwenang mengakses/mengubah transaksi privat.
- Jangan commit secret, data produksi, fixture warga asli, binary build atau volume. Tidak ada fallback auth permissive atau bypass security/test.
- Perubahan schema melalui migration versioned, forward-compatible bila memungkinkan. Jangan reset/prune database produksi. Jangan menjalankan deployment atau merge tanpa izin.
- Test failure, skipped test, limit lingkungan dan asumsi harus dilaporkan. Jangan disable gate untuk membuat CI hijau.

## Cara bekerja
1. Baca dokumen terkait, kode terkini, tes, dan branch. Tentukan scope serta acceptance criteria yang terdampak.
2. Implementasikan perubahan yang diminta pada kode dengan tes positif dan negatif; pertahankan invariant domain dan keamanan.
3. Jalankan lint, typecheck, unit, integration PostgreSQL nyata (RLS runtime role), E2E, build, security scan, deploy smoke dan restore drill sesuai scope perubahan. Tambahkan instruksi reproduksi. Jangan menganggap docs-only PR sebagai aplikasi siap jalan.
4. Perbarui dokumen bila implementasi berbeda; perubahan keputusan bisnis/security perlu persetujuan pemilik. Buat PR dengan scope, risiko, migration/rollback, bukti test, dan outstanding items. Jangan merge sendiri.
