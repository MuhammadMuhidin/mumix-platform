# Kontrak standardisasi MUMIX Platform

Kas (`cash`), Resto (`order`) dan Reservasi (`booking`) adalah produk existing. Kos, Laundry dan Absen ditambahkan pada registry operator dan CI dengan kontrak yang sama. Registrasi tidak berarti lulus CI atau siap produksi.

Satu repositori, satu kontrak lintas produk. Resto, Reservasi dan Kas tetap memiliki database serta fitur bisnis terisolasi. Landing mengikuti kontrak operasional yang relevan tanpa akun/database.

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

## Checkpoint 3 — fresh deploy seluruh platform

```sh
make config
make deploy
make verify
```

- Tanpa PRODUCT atau PRODUCT=all: seluruh produk dan shared scanner. PRODUCT tertentu tetap mendukung operasi existing.
- Config membaca kapasitas Docker, menghitung limit awal (target maksimum 65% RAM dan 80% CPU; minimum scanner 3 GiB, MinIO 256 MiB), membuat .env produksi privat melalui generator existing dan menyiapkan network proxy jika belum ada.
- Masukkan WA untuk produk baru dan Gmail App Password bila SMTP benar-benar baru; admin email/password dimasukkan saat bootstrap deploy. Tidak ada password admin yang disimpan ke .env.
- Existing .env dan secret tidak ditimpa. Konfigurasi legacy/invalid harus dipulihkan; resource existing tanpa konfigurasi menghentikan operasi. NPM, DNS dan TLS publik tetap menjadi prasyarat eksternal.
- Deploy validasi semua konfigurasi sebelum build, scanner dahulu lalu Landing, Order, Booking, Cash, Kos, Laundry, Absen; rilis bisnis sehat dengan revisi sama dapat dilanjutkan dengan bootstrap admin yang idempoten. Revisi existing berbeda menggunakan update.
- Verify: scanner, semua produk, SMTP TLS/auth host; VERIFY_PUBLIC=1 menambah HTTPS publik. Limit awal adalah perkiraan kapasitas, bukan pengukuran runtime; gunakan resource-adjust setelah penggunaan aktual tersedia.
- Gate shared CI mencakup test bootstrap dan dispatch. Full CI tetap wajib.

## Checkpoint 4 — shared authentication policy

- Sesi baru seluruh produk 12 jam, cookie Secure/HttpOnly/SameSite Strict, path /.
- Argon2id untuk hash baru: 64 MiB, 3 iterasi, parallelism 1; verifikasi hash lama tetap mengikuti parameter encoded di hash.
- Shared constants untuk masa sesi, cookie dan batas password; token existing tetap dalam format sebelumnya.
- Tidak mengubah deadline sesi existing, identitas akun, schema, atau database.
- Perlu E2E, uji login paralel dengan limit RAM, dan verifikasi kompatibilitas sebelum merge.

## Checkpoint 5 — shared readiness contract

- Endpoint kanonis bisnis /api/health/ready; Booking /api/health tetap kompatibel.
- Internal dan public probe menolak redirect, selain HTTP 200, JSON salah, serta timeout.
- Internal probe berbagi generator JavaScript dan public probe yang sudah ada; payload Booking lama tetap diterima melalui adapter agar update dari rilis existing tidak rusak.
- Operator image Order menyertakan shared security module yang dibutuhkan bootstrap admin.
- Validasi role/database/storage tiap produk tetap dipertahankan; probe bukan pengganti gate RLS.

## Checkpoint 6 — shared login presentation

- Satu komponen login-shell untuk struktur kartu, heading, ikon, deskripsi dan status email/password.
- Salinan tersinkron di ketiga produk dan diperiksa gate design system.
- Label pending login seragam; adapter form dan routing existing dipertahankan, termasuk label username legacy.
- Perlu build/typecheck/E2E mobile dan desktop; tidak mengklaim semua tampilan atau form bisnis sudah identik.

## Checkpoint 7 — safe state reader

- Pembacaan JSON release/pending lintas produk memakai satu primitive: file reguler 0600 milik operator, tanpa symlink, duplicate key atau JSON rusak.
- Fresh deploy membaca canonical active release view tanpa mengubah format state native; legacy Booking tetap didukung.
- Atomic write existing tetap dipertahankan. Lifecycle dan migrasi format state penuh masih terbuka.

## Checkpoint 8 — lifecycle guards

- Common fail-fast rollout decision, including no-op verification for same revision and rejection of deploy over a different active release.
- One symlink-safe exclusive lock primitive for native business operators, preserving existing lock filenames. Cash verify/status/logs now use the same lock rather than racing writes.
- Bootstrap admin on an existing release requires the active checkout and verified readiness. Cash has no native pending record; matching active image/schema is required.
- Existing rollback and migration recovery mechanisms remain adapter-specific. No data migration or restore claim.

## Checkpoint 9 — common local archive publication and restore probe

- Local backup publication for all three products shares a private destination-side staging, archive and object checksum verification, durable no-overwrite publication and final checksum.
- Cash preserves its financial manifest and optional offsite backup; Order/Booking preserve their existing revision and schema metadata.
- Shared isolated PostgreSQL restore-drill now accepts Cash with its migration checksum order and role names, in addition to Order/Booking. This is not a full object-store/application restore; Cash's existing end-to-end drill stays mandatory.
- New tests cover publication/corruption for each product. No production backup or restore has been executed.

## Scope final — operasional dan pengalaman pengguna

Sesuai arahan pengguna, target bukan penyatuan arsitektur. Jangan memperluas scope ke migrasi role database, TOTP, API, framework, perubahan bisnis atau penyatuan backend.

| Area | Kriteria penerimaan |
| --- | --- |
| Konfigurasi | Fresh config otomatis mengisi secret dan resource; nama parameter umum kanonis, alias lama kompatibel; tanpa rotasi secret |
| Deployment | make config/deploy/verify seluruh platform, bootstrap admin, kesehatan dan retry aman |
| CLI | Prompt, konfirmasi password, hasil sukses/error mudah dipahami |
| Maintenance | Perintah existing dan perilaku aman tetap tersedia |
| Auth | Login/logout, masa sesi, penggantian password dan status email konsisten |
| UI | Header, judul, tombol, form, modal, pagination, spacing dan responsivitas konsisten |
| Validasi | Unit, fresh deploy, maintenance, browser mobile/desktop dan Full CI lulus |

Checkpoint terdahulu tetap tercatat; perubahan internal yang tidak relevan perlu review, bukan perluasan kontrak. Tidak perlu menyeragamkan skema internal yang berbeda untuk memenuhi kontrak pengalaman pengguna.

## Checkpoint 10 — konfigurasi kanonis dan perbaikan fresh config

- APP_PORT menjadi nama kanonis pada konfigurasi Order baru. ORDER_PORT lama tetap didukung dan konflik nilai ditolak.
- Generator Cash menemukan modul konfigurasi bersama saat dijalankan sebagai script.
- Validasi pemilik file konfigurasi dan perlakuan alias resource konsisten, termasuk resource-adjust.
- Secret khusus produk tidak diseragamkan paksa; tidak ada perubahan ke file .env existing.

Jangan mengubah volume, merotasi secret, menghapus history migrasi, melemahkan gate atau mengubah data produksi. Jangan menandai selesai sebelum pengujian terverifikasi.

## Checkpoint 11 — pagination

- Shared pagination controls digunakan oleh Order, daftar/laporan/manual reservation Booking, serta admin/workspace/invoice/public member Cash.
- Tidak mengubah query, ukuran halaman, filter atau logika bisnis; navigasi batas halaman disabled dengan tampilan seragam.
- Verifikasi browser masih wajib.

## Checkpoint 12 — CLI dan urutan bootstrap

- Hasil operasi per produk memiliki format `[product] action: berhasil/gagal` yang sama. Native detail dan exit code dipertahankan, tanpa mencetak secret.
- Fresh deploy Cash menyelesaikan bootstrap admin setelah migrasi sebelum start frontend, seperti Order/Booking. Retry memakai marker existing dan admin idempoten; tidak merotasi kredensial.
- Fixture generator Cash mencakup rencana resource otomatis; test konflik alias diperketat untuk ketiga produk.

## Checkpoint 13 — auth dan UI dalam scope

- Shared password-change card, status email dari read-model aktual, pending logout, dan pesan login ulang untuk pemilik pelanggan.
- Audit source: ketiga produk mencabut sesi lama saat password diubah; pemilik pelanggan harus masuk kembali. Admin menerbitkan sesi baru untuk perangkat saat ini; kasir/staf operasional mempertahankan perilaku existing. Logout mencabut sesi area terkait saja. Tidak mengubah kebijakan akun/database.
- Standard modal, judul halaman, kontrol form dan spacing diperkuat melalui CSS kanonis; modal bisnis khusus tidak dipaksa berukuran sama. Pagination riwayat langganan Booking juga memakai komponen bersama.
- Pengujian browser, sesi, email, dan Full CI tetap belum dinyatakan lulus tanpa eksekusi.

- Fresh config Cash dengan rencana bootstrap hanya menulis resource kanonis, seperti Order/Booking. File existing serta mode fixture legacy tetap didukung.

## Checkpoint 14 — perbaikan regresi hasil audit

- Cash update revisi yang sama tetap menjalankan recovery native untuk container yang hilang, tanpa mengabaikan image, schema, backup, atau volume guard. Deploy revisi yang sama masih verify-first.
- Whole-platform config melengkapi hanya resource kosong pada konfigurasi instalasi belum berjalan; nilai terisi, alias, komentar dan secret dipertahankan. Konflik, resource tidak valid, atau konfigurasi resource hilang pada stack existing ditolak. Tidak merotasi secret.
- Landing image baru diberi label revisi; deploy ulang dari checkout bersih dengan image/label/health/page yang cocok melewati build dan merekonsiliasi config. Image lama tanpa label atau revisi berbeda dibangun melalui jalur semula.
- Test regresi ditambahkan; Full CI dan runtime tetap wajib.
