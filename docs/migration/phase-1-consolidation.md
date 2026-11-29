# Phase 1 — Konsolidasi Git dan direktori produk

Phase 0 masuk `main` di `aa1cfa2317a02915ef0709bd23317c3068979131`. Ref `main` sumber masih menunjuk SHA audit ketika impor dijalankan. Setiap commit impor memiliki commit sumber asli sebagai parent. Tree produk pada saat impor identik dengan tree sumber.

| Produk | SHA sumber | Commit impor | Tree produk saat impor |
| --- | --- | --- | --- |
| Landing | `f1f8d420fa46bc7018f338bd102253097f54ecce` | `2c7ce618da5cec6c0759f6a2b1f5e8903c353d50` | `14b5b52417b858da04a1087761e88888dc292a58` |
| Wedding | `9958a5e890db5eb707d55345c11b1796cd5afc53` | `67a3961e74322b3cb899bab0d826759212ac4b7e` | `a09dd5de1a3f46e34449ffb884a602a045408350` |
| Cash | `390f8b5644083a755179c7b19cff07d22a7f812f` | `dbb9be176e82098fb393e061440d4eda5a939723` | `6a691a4ee4c53738f7ca306e37cede8441c4f0b4` |

Saat PR siap digabung, gunakan **Create a merge commit**. Setelah merge, jalankan `git merge-base --is-ancestor <sha-sumber> main` untuk setiap baris. Untuk membatalkan perubahan Git gunakan PR revert yang ditinjau. Pemulihan runtime dan data mengikuti [runbook rollback](migration-and-rollback.md#runbook-rollback).

## Penyesuaian path

- Entry point Wedding memakai root produk untuk deploy dan scanner. Fingerprint image memakai prefix path Git produk. Scanner mengarsipkan committed tree Wedding dengan path relatif semula. Tes scanner mengecek bahwa arsip memuat produk dan mengecualikan file di root monorepo.
- Drill Cash membuat clone lokal dari root Git, checkout commit yang sama dengan image sintetis yang sedang diuji, lalu masuk ke root Cash sebelum skenario rollback. Kontrol histori, checksum dan skenario drill tetap dipakai.
- Lima workflow sumber diaktifkan pada root `.github/workflows`. Direktori kerja, lockfile, filter perubahan dan path artifact menunjuk produk yang sesuai. Salinan workflow di bawah produk mencatat sumber impor. Job dan tes/scanner tetap aktif. Dua perintah prune builder global di workflow Wedding dikeluarkan. CI membutuhkan runner dengan kapasitas build yang mencukupi.
- Setelah commit impor, diff produk terbatas pada skrip infrastruktur dan tes operasional yang terdampak lokasi. Source aplikasi, skema, SQL migrasi, lockfile, Dockerfile dan Compose identik dengan sumber.

`git diff --check` pada commit penyesuaian lulus. Diff impor penuh melaporkan tujuh akhir file dengan baris kosong yang memang ada pada blob sumber.

## Hasil verifikasi

| Pemeriksaan | Hasil |
| --- | --- |
| Git, Compose, dan workflow | Tiga SHA sumber adalah ancestor branch. Hash ketiga tree impor sama. Enam konfigurasi Compose (Landing default, Wedding default/provision, Cash dev/prod/proxy) identik setelah normalisasi path absolut. Kelima workflow lulus actionlint. Semua job dan langkah sumber tercakup, dengan penyesuaian path/filter dan penghapusan perintah prune. |
| Landing | Build host dan 3 tes lulus. Artefak `dist/` identik dengan build host Phase 0. Build multi-stage dan smoke Nginx lulus pada fixture runner. Uji memakai Dockerfile sementara dengan CA Cloud dan layer build gabungan, healthcheck langsung tanpa proxy, serta mode file runtime yang dapat dibaca worker. Build dengan susunan layer sumber terhenti karena `ENOSPC`. |
| Wedding | Tes pemilihan image, database config, production guard, CPU limit dan scanner registry lulus. Lima tag image dan empat fingerprint migrasi sama dengan sumber. Typecheck/build frontend lulus. Lint, Vitest dan knip mereproduksi failure Phase 0. Gitleaks membaca sekitar 14 MB dan lulus. Trivy memeriksa konfigurasi dan mengembalikan temuan HIGH `DS-0002` yang sama. |
| Cash | Lint, typecheck, 6 unit Node, 6 unit operasi Python, build standalone dan checksum 10 SQL lulus. Clone drill dapat checkout revisi yang sama dan menemukan manifest schema dari root Cash. |

Wedding dan Cash masih membutuhkan full stack Docker, integrasi, browser, security scan penuh dan rehearsal rollback. Belum ada verifikasi data production. [Audit Phase 0](phase-0-audit.md) dan [temuan sumber](source-findings.md) mencatat baseline dan blocker. Rilis dari monorepo tetap memerlukan bukti gate operasional dan persetujuan production.

## Kandidat Phase 2

Manifest registry untuk `node:24-bookworm-slim` pada 29 November 2026 menunjuk index `sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530`, sama dengan pin stage build/operator Cash. Uji kompatibilitas sebelum memakai pin tersebut di Wedding mencakup build container, engine Prisma, modul native, startup dan runtime. [Rencana Phase 2](migration-and-rollback.md#phase-2--dependensi-dan-image)

## Status CI GitHub

Pada pembukaan PR, GitHub belum menampilkan workflow run atau check pada commit PR. Kelulusan workflow dicatat lewat actionlint dan perbandingan terhadap definisi sumber. Hasil runner GitHub masih perlu dikonfirmasi sebelum penerimaan.
