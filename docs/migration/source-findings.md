# Temuan pada sumber sebelum migrasi

Temuan dicatat untuk pemilik produk. Reproduksi memakai checkout sumber pada [SHA baseline](phase-0-audit.md). Perbaikan memerlukan pekerjaan dan persetujuan tersendiri.

| Produk | Temuan | Bukti baseline | Dampak terhadap migrasi |
| --- | --- | --- | --- |
| Wedding | Lint frontend gagal karena `_state` dan `_data` tidak digunakan pada action editor. | `pnpm --dir services/web-frontend lint`, batas nol warning. | Gate lint perlu tetap aktif. |
| Wedding | Vitest gagal me-resolve `@/lib/invitation-limits` pada tiga suite kontrak dan renderer. Tes artwork katalog juga gagal pada assertion CSS. | `pnpm --dir services/web-frontend test` menghasilkan 4 file gagal, 10 lulus, dan 27 tes lulus. | Baseline belum menguji renderer kontrak tema secara lengkap. Assertion artwork yang gagal menunjukkan kegagalan uji dan perlu diagnosis terpisah untuk menentukan dampak UI. |
| Wedding | `knip` menandai export `invitationSummary` yang tidak dipakai. | `pnpm --dir services/web-frontend knip` keluar dengan status 1. | Gate unused-code perlu tetap aktif. |
| Wedding | Trivy menandai `DS-0002` HIGH pada migration Dockerfile karena stage image tidak mendeklarasikan user non-root. | `make security-config` menghasilkan 1 HIGH dan 0 CRITICAL untuk `infra/deploy/migrate.Dockerfile`. | Perlu review pemilik sebelum perubahan pada image atau gate. Migrasi dan verifikasi histori pada PostgreSQL tetap harus diuji. |
| Wedding | Semgrep menemukan referensi action dengan tag mutable dan migration Dockerfile tanpa user non-root. | Native Semgrep `1.186.0` dengan `p/owasp-top-ten` melaporkan 11 finding blocking pada kedua revisi Phase 5. | Gate SAST masih gagal. Audit supply chain memerlukan review pemilik. |
| Wedding | Dependency transitif `effect` versi `3.20.0` dilaporkan HIGH pada `CVE-2026-121707`. | Trivy SCA `0.76.2` melaporkan advisory yang sama di empat lockfile pada kedua revisi Phase 5. | Gate SCA masih gagal. Perubahan dependency memerlukan pekerjaan yang ditinjau terpisah. |

Batas disk, CA proxy, hasil scan yang belum selesai dan suite yang belum berjalan dicatat pada [laporan audit](phase-0-audit.md). GitHub Actions melaporkan failure pada sejumlah run sumber. Metadata yang tersedia tidak menunjukkan langkah yang gagal sehingga penyebab run tidak disamakan dengan hasil lokal.
