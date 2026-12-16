# Kontrak standardisasi MUMIX Platform

Satu repositori, satu kontrak lintas produk. Order, Booking dan Cash tetap memiliki database serta fitur bisnis terisolasi. Landing mengikuti kontrak operasional yang relevan tanpa akun/database.

## Checkpoint 1 — input admin (diimplementasikan)

- Bootstrap interaktif: email, password tersembunyi, ulangi password, 15–128 karakter.
- Bootstrap noninteraktif: ADMIN_EMAIL dan ADMIN_PASSWORD; ADMIN_USERNAME lama tetap diterima Order/Booking agar integrasi existing tidak putus.
- Reset interaktif wajib konfirmasi, tidak menggunakan password environment; username lama tetap dapat direset.
- Tidak mengganti akun existing atau schema; validasi identitas spesifik produk tetap berlaku.
- Password dikirim melalui stdin, tidak melalui argv atau Compose environment.
- Test shared dan test adapter wajib lulus sebelum merge.

## Checkpoint 2 — primitive konfigurasi dan verifikasi (diimplementasikan)

- Parser .env privat 0600, nama/format key dan deteksi duplikasi bersama.
- Normalisasi alias CPU/RAM: nilai berbeda yang sama-sama terisi ditolak; placeholder kosong lama Cash tetap kompatibel.
- Validator CPU/RAM bersama, termasuk satuan m/M/g/G.
- Lock fail-fast Order dan Booking; Cash sudah fail-fast pada operasi mutasi. Filename lock existing dipertahankan.
- Cash verify menolak checksum migrasi berbeda dari rilis sehat.
- Validasi secret, key wajib, port, WA, konfigurasi backup dan role tetap pada adapter sesuai kebutuhan produk; generator/lifecycle penuh masih terbuka.

## Gate penyelesaian (belum seluruhnya diimplementasikan)

| Area | Target | Bukti kelulusan |
| --- | --- | --- |
| Configuration | Parser/permission/alias/resource/secret dan legacy handling bersama | Fixture instalasi baru + konfigurasi lama seluruh produk |
| Deployment | Lifecycle, lock, release state, recovery, idempotensi, rollback, output seragam | Full CI dan upgrade/restore drill |
| Auth | Email sebagai identitas, password, session, reset, activation, TOTP, rate limits | Migrasi akun legacy teruji tanpa kehilangan akses; E2E lintas produk |
| Infrastructure | Compose, role PostgreSQL/RLS, storage, health, backup/restore | Contract test dan recovery drill |
| UI/UX | Design system, login, dashboard, admin, modal, pagination, responsive | Browser contract mobile/desktop |
| Engineering | API/error/input/migration/dependency/CI convention | Gate lint/unit/integration/E2E/security yang berlaku |

Jangan mengubah volume, merotasi secret, menghapus history migrasi, melemahkan gate atau mengubah data produksi demi kesamaan penamaan. Perbedaan bisnis dan kebutuhan keamanan terdokumentasi sebagai adapter, bukan duplikasi core. Jangan menandai standardisasi selesai sampai seluruh gate terbukti.
