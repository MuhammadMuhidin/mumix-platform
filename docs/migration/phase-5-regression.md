# Phase 5 — Bukti verifikasi regresi

Kandidat aplikasi adalah merge Phase 4 `39a4b5f44b7d5d6e6b44c32d4b6fd1dcd8c06791`. SHA sumber, schema, Compose dan kondisi baseline ada di [inventaris audit](source-inventory.md). Branch Phase 5 menambah pemeriksaan dan laporan. Pengujian runtime memakai data sintetis dan loopback, dengan fixture berbeda untuk sumber dan kandidat. Production tidak diakses.

## Hasil sebelum dan sesudah

| Cakupan | Bukti | Hasil |
| --- | --- | --- |
| Source, UI, API, auth, workflow bisnis | Perbandingan Git memakai mode, tipe dan hash blob. Blob aplikasi dan suite unit/integrasi/E2E produk identik. Perubahan produk yang terdeteksi terbatas pada Dockerfile, lockfile Landing, dokumentasi dan skrip operasi yang disetujui. | Lulus statis. Pemeriksa juga menolak fixture perubahan file UI. Hitungan Landing pada Phase 0 dikoreksi dari 15 menjadi 16 berdasarkan tree sumber. |
| Konfigurasi stack dan network | `docker compose config` sebelum dan sesudah untuk Landing default, Wedding default/provision, serta Cash dev/prod/NPM. Normalisasi hanya path checkout. Ketiga frontend memakai alias kanonis. Network privat dan nama volume produksi berbeda antarpasangan produk. | Enam konfigurasi efektif identik. Bukti ini mencakup attachment frontend ke network `proxy`, nama volume dan identitas konfigurasi. Rehearsal tiga stack bersamaan masih terbuka. |
| Landing UI, navigasi, API statis dan keamanan header | Chromium `156.0.8078.79`, Playwright `1.65.1`, viewport 390×844 dan 1440×900 dengan reduced motion. Gambar, urutan fokus, link, screenshot penuh dan enam respons HTTP dibandingkan. Redirect diuji tanpa mengikutinya. | Lulus. Kedua gambar berbeda viewport memiliki hash baseline dan kandidat yang sama pada viewport masing-masing. Status `200`, `404`, `308`, content type, CSP, frame denial dan query redirect cocok. Mode baca file dinormalkan pada kedua container audit karena checkout Cloud privat. |
| Wedding service | Pemeriksaan suite existing menggunakan Node 24, pnpm terkunci, fixture lokal dan log per service. | Empat service backend lulus lint, typecheck, knip, build dan suite existing pada kedua revisi. Auth 22/22, order 17/17, invitation 15/15 dan media 19/19. Frontend lulus typecheck dan build. Lint, knip dan Vitest tetap gagal seperti baseline. Vitest pada tree Wedding lengkap menghasilkan 27/28 kasus lulus, 1 gagal dan 3 file suite gagal memuat pada kedua revisi. |
| Wedding security | Gitleaks dan Trivy config dieksekusi dari tree masing-masing dan hasil dibandingkan. | Gitleaks lulus pada keduanya. Trivy mengembalikan temuan HIGH `DS-0002` yang sama pada Dockerfile migrasi. Temuan existing tetap tercatat dan gate tetap memblokir. Semgrep menemukan 11 finding blocking yang sama. SCA Trivy menemukan advisory HIGH `CVE-2026-121707` di empat lockfile pada masing-masing revisi, tanpa temuan CRITICAL. Scan image dan security gate full stack belum terverifikasi. |
| Cash schema dan data | Semua 10 migrasi diterapkan pada masing-masing database PostgreSQL `17.12` sintetis. Historinya dan struktur tabel, kolom, constraint, fungsi, indeks, policy RLS serta trigger dibandingkan. | Lulus pada fixture. Snapshot skema kedua revisi identik dengan SHA-256 `7664021d8f947419a76169f4526c0c5301c5b529e986375ee837c1d17e67b46a`. Kompatibilitas salinan data production belum diuji. |
| Cash lint, typecheck, unit, keamanan dan operasi | Suite existing berjalan dari kedua checkout. PostgreSQL fixture memakai role migrator/control/tenant/public. Suite keamanan menguji sesi, logout, ownership, RLS, reuse koneksi, race dan pembatasan akses. | Kedua revisi lulus lint, typecheck, build standalone, 6 unit, 6 tes operasi dan 8 tes keamanan. Hasil role, sesi, RLS dan race cocok pada fixture lokal. Audit npm aplikasi/operator dan Gitleaks lulus pada kedua revisi. Scan image production belum diverifikasi. |
| Cash integrasi dan browser | Jalankan suite tanpa mengubah atau menonaktifkan tes. PostgreSQL native dan image MinIO yang dipatok tersedia. ClamAV belum tersedia, dan server signature resmi menolak request runner dengan HTTP `403`. | Kedua revisi menghasilkan 16/20 integration dan 8/11 E2E lulus. Nama kasus dan status hasil sama. Empat integration serta tiga E2E yang belum lulus mencapai jalur bukti dan menerima atau terhenti pada respons pemindai tidak tersedia. Pengujian upload/download bukti dengan pemindaian aktif tetap terbuka. |
| Policy operasi dan rollback | Fixture root menguji scope produk dan penolakan migrasi yang beda. Restart/rollback Landing pada Docker audit memakai dua image sebagaimana [bukti Phase 3](phase-3-operations.md). | 8 fixture operasi dan 10 fixture detektor CI lulus di kandidat. Rehearsal backup, restore, rollback dan media pada stack penuh Wedding/Cash tetap terbuka. |

Histori, kolom dan constraint auth Wedding pada PostgreSQL `16.16` menghasilkan SHA-256 `943fe028a771bfec029817ec93b99914db60427d2f198eb1b95d6664cfb2fd87` pada kedua revisi. Fixture auth memakai role runtime non-superuser terpisah dari owner migrasi dan Redis 7 dengan state temporer. Vitest frontend awal dijalankan dari fixture subtree sehingga dua referensi ke migrasi invitation gagal dibaca. Kedua revisi diuji ulang dalam tree lengkap, dan angka pada tabel berasal dari pengulangan itu. Ini mencakup sesi dan revokasi auth, dengan full stack dan ACL Redis production masih terbuka.

SHA-256 screenshot Landing pada 390×844 adalah `f8a237ccd940d04ee1889cd66eb2c8dfe21f885143c40dc7f2ce3c5e5a358657`. SHA-256 pada 1440×900 adalah `9b745518b6e89388fe8e4e24d83ffe450f318d932cd40dafa524dd3e7b50622d`.

## Reproduksi pemeriksaan repo

Dari checkout dengan riwayat sumber lengkap, jalankan dengan Python 3.12+ dan Docker Compose v2 yang mendukung overlay Cash.

```sh
python3 -B tests/regression/compare-baseline.py
python3 -B .github/scripts/test-detect-changes.py
python3 infra/deploy/test-operations.py
```

Pemeriksa baseline memakai hasil render Compose dengan ENV sintetis di direktori temporer. Pemeriksa hanya menjalankan render Compose dan mencetak ringkasan. Data database dan nilai ENV tidak dibaca dari state operator. Ops fixture membutuhkan akses membuat lock pada `/run/lock`.

Untuk UI Landing, build kedua revisi dan jalankan kedua image pada port loopback yang berbeda. Siapkan Playwright `1.65.1` pada direktori tool isolasi dan Chromium yang sudah dipasang. Isi dua origin lokal dan jalankan pemeriksaan dari root repo.

```sh
NODE_PATH="$tooling_dir/node_modules" CHROMIUM_PATH=/usr/bin/chromium \
BASELINE_URL=http://127.0.0.1:13170 CANDIDATE_URL=http://127.0.0.1:13171 \
node tests/regression/landing-browser.cjs
```

## Gate sebelum Phase 6

- Jalankan seluruh workflow di runner yang mampu membangun semua image. GitHub Actions pada merge Phase 4 gagal mulai karena masalah pembayaran atau batas pengeluaran. [Run Phase 4](https://github.com/MuhammadMuhidin/mumix-platform/actions/runs/46230648081)
- Ulangi full stack dan browser Wedding, termasuk peran lintas domain, publikasi, media, dan frontend existing. Tinjau failure frontend dan temuan HIGH yang dicatat pada baseline. Perbaikan aplikasi dan hardening harus direview terpisah. [Temuan sumber](source-findings.md)
- Ulangi Cash dengan ClamAV dan signature yang tersedia. Jalankan semua alur bukti, backup/restore dan pengujian image runtime/operator. Uji ulang Wedding/Cash pada salinan data yang diotorisasi dan lakukan rehearsal independensi serta rollback sebelum cutover.

Hasil di atas belum memenuhi final acceptance. [Matriks penerimaan](migration-and-rollback.md#phase-5--matriks-regresi)
