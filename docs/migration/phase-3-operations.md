# Phase 3 — Operasi dan deployment per produk

Phase 2 masuk `main` di `6492f18a572617f0b54f5ad0ed752fbe5d9703cb`. Phase 3 menambahkan CLI root dengan target `config`, `status`, `build`, `deploy`, `update`, `restart`, dan `rollback`. Satu invocation menargetkan satu project. Root update memakai checkout rilis yang sudah dipilih operator. `DEPLOYED_REVISION` dapat dipakai untuk melewati operasi Docker saat tree produk sama dengan rilis aktif. Workflow fixture baru hanya menjalankan pengujian.

## Batas operasi

- Compose dan template existing dipakai dari context masing-masing. ID project, credential, port, routing, resource limit, healthcheck, policy log, network, dan nama volume tetap berasal dari konfigurasi produk. [Pemetaan Compose](../../infra/compose/README.md)
- Landing menyimpan tag ber-ID image sebelum rollout. Restart mempertahankan container dan image existing. Rollback memerlukan tag dengan ID yang cocok dan container existing.
- Wedding memakai guard volume, lock dan pemeriksaan proyek yang sama dengan deploy existing. Restart tetap pada aplikasi. Rollback memerlukan target dengan konfigurasi dan skema kompatibel. Empat database harus memiliki histori dan checksum yang identik, tanpa migrasi tertunda, sebelum Docker menghentikan frontend. Worker tetap memakai image backend.
- Cash tetap memakai state dan lock operator existing. Restart membutuhkan container frontend dengan image yang sama dengan rilis sehat serta mengecek kembali health. Rollback memakai pemeriksaan histori dan identitas image existing dari `ops.py`.

## Hasil pemeriksaan

| Pemeriksaan | Hasil |
| --- | --- |
| Compose | Validasi root lulus pada Landing, Wedding dengan fixture ENV, serta Cash loopback dan overlay NPM dengan state fixture privat. Definisi Compose, ENV template, dan file ingress identik dengan Phase 2. |
| Landing | Docker lokal dengan dua image audit menjalankan restart dengan container ID yang sama, pergantian image, rollback ke image awal dan cek health. Konfigurasi CLI Docker pada fixture memakai konteks lokal tanpa injeksi proxy egress. |
| Wedding | Tes existing pemilihan build, database config, production guard dan CPU limit lulus. Fixture membuktikan restart tidak memanggil service data, update yang hanya mengubah tree Cash tidak memanggil Docker, serta rollback memeriksa keempat histori sebelum operasi mutasi. Fixture dengan migrasi tambahan dihentikan sebelum `stop` atau `up`. |
| Cash | Enam tes operasi dan checksum 10 SQL lulus. Fixture membuktikan restart hanya menyentuh frontend pada project Cash dan menolak container dengan image berbeda. |
| Tes root | Delapan tes fixture lulus dengan Docker tiruan. Pemeriksaan sintaks shell, actionlint, link dokumentasi dan whitespace lulus. |

Reproduksi fixture root dengan `python3 infra/deploy/test-operations.py` pada Linux yang dapat membuka lock di `/run/lock`. [Panduan rollout dan rollback](../../infra/deploy/README.md)

## Gate cutover

Percobaan uji guard pada PostgreSQL 16 Alpine sintetis berhenti saat Docker mengekstrak image karena `ENOSPC`. Uji kueri terhadap database riil dan rehearsal full stack Wedding/Cash masih diperlukan pada salinan data yang diotorisasi dan terisolasi. Konfirmasi histori dan volume PostgreSQL, sesi/auth, Redis dan media Wedding, RLS dan storage Cash, serta backup/restore dan rollback. Cek bahwa kedua ingress yang tidak dipilih tetap sehat selama satu produk dioperasikan. Lakukan inventaris read-only atas mount dan state production sebelum memilih cutover. Perubahan production memerlukan persetujuan pemilik.

[Audit Phase 0](phase-0-audit.md) mencatat failure frontend Wedding, temuan HIGH dari Trivy, dan gap verifikasi. [Bukti Phase 2](phase-2-builds.md) mencatat batas disk dan runner GitHub Actions. Gate tersebut tetap terbuka saat meninjau Phase 3.
