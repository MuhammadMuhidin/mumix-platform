# Phase 4 — CI berbasis perubahan produk

Phase 3 masuk `main` di `cccacb8bd48471f8876c64deeb49f7ff0086b04f`. [Platform CI](../../.github/workflows/platform-ci.yml) menjadi entry point untuk PR, push ke `main`, push preflight Wedding yang sudah ada, dan dispatch manual. Produk tetap memakai workflow masing-masing melalui `workflow_call`.

## Deteksi perubahan

| Perubahan atau trigger | Gate yang dijadwalkan |
| --- | --- |
| Hanya source Cash | Cash. Perubahan Compose atau file operator Cash juga menjalankan fixture operasi. |
| Landing | Build dan smoke Landing. Perubahan Compose juga menjalankan fixture operasi. |
| Wedding | Matrix service, infra, E2E dan security source Wedding. Perubahan Dockerfile memanggil preflight. Perubahan Compose, template ENV, skrip deploy atau histori migrasi memanggil fixture operasi. |
| Workflow produk | Gate produk terkait. Workflow preflight Wedding juga memanggil preflight. |
| `Makefile`, shared infra atau dispatcher | Semua gate. |
| Hanya dokumentasi root | Seleksi dan status agregat. |
| Dispatch manual | Pilih `all`, `landing`, `wedding`, `cash`, atau `operations`. |
| Push ke `fix/pnpm-prune-store-config` | Preflight Docker Wedding, sesuai trigger yang sudah ada. |

Untuk PR, Git membandingkan merge base dengan head PR. Push dibandingkan dengan snapshot sebelum dan sesudah. Detektor membaca nama file sebagai data berakhir NUL, dan memperlakukan rename sebagai hapus dan tambah sehingga kedua produk terdeteksi. Tidak ada pagination atau batas 300 file dari filter `paths` GitHub. Bila ref hilang, history dangkal, atau merge base tidak unik, seluruh gate dipilih. Workflow tetap menguji merge candidate pada event PR seperti sebelumnya.

Status **Verifikasi platform** muncul dari satu job agregat. Gate terpilih harus berakhir `success`. Gate yang semestinya dilewati harus berakhir `skipped`. Deteksi yang gagal, output yang hilang, atau gate terpilih yang gagal, dibatalkan, atau dilewati memblokir status agregat. Sebelum menetapkannya sebagai required check, pemilik perlu memverifikasi run nyata dan menyesuaikan referensi nama check lama di ruleset. Phase ini tidak mengubah settings atau ruleset GitHub.

## Tes, keamanan, cache dan rilis

- Landing mempertahankan build, tes HTML, health, aset dan redirect. Wedding mempertahankan matrix lint/typecheck/Vitest/knip/build, Compose/snapshot, migration offline, least privilege, Redis ACL, Playwright, Gitleaks, Semgrep, Trivy dan preflight Docker. Cash mempertahankan lint/typecheck, unit/integration/security tests, build, Playwright, bootstrap, backup/restore drill, npm audit, secret scan, scan image serta paket rilis. Tes operasi tetap dijalankan sesuai cakupan.
- Cache npm dan pnpm memakai lockfile produk. BuildKit Wedding tetap memakai cache internal yang tersedia pada runner yang sama. Base Node berbagi digest bila produk berjalan pada daemon yang sama. Cache lintas produk yang dapat ditulis tidak ditambahkan. Workflow tidak mewariskan secrets ke callee dan tetap memakai `contents: read`.
- Paket Cash `mumix-cash-<SHA>` dengan `release.tar.zst` dan `release.sha256` tetap dihasilkan hanya setelah gate Cash lulus pada dispatch manual dari `main` dengan pilihan `cash` atau `all`. Push dan PR memverifikasi Cash tanpa publikasi paket. Tidak ada job deploy atau restart production. Operator tetap memakai [panduan operasi](../../infra/deploy/README.md) setelah persetujuan.
- Concurrency membatalkan run PR lama saat ada commit pengganti. Push dan dispatch memiliki identitas run sendiri sehingga validasi produk pada satu push tidak dibuang karena push berikutnya mengubah produk lain.

## Bukti lokal dan rollback

Jalankan `python3 -B .github/scripts/test-detect-changes.py` dari root. Sepuluh fixture lulus, meliputi perubahan Cash saja, path Docker Wedding, perubahan dokumentasi dan shared, dispatch manual, rename antarproduk dengan newline, delete, merge base PR versus snapshot push, diff 321 file, fallback SHA, dan penulisan flag. Ketujuh workflow lulus actionlint `1.7.7`. Delapan skenario agregat lulus untuk gate terpilih, docs-only, output hilang, deteksi gagal, dan hasil gate gagal/dibatalkan/dilewati. Definisi job serta permission enam workflow dibandingkan dengan Phase 3. Penyesuaian tambahan pada langkah release Cash mengunci dispatch manual `main` melalui kondisi caller dan callee.

Pada baseline merge Phase 3, anotasi GitHub Actions menyebut masalah pembayaran akun atau batas pengeluaran sehingga job tidak dimulai. [Anotasi baseline](https://github.com/MuhammadMuhidin/mumix-platform/actions/runs/46230035837/job/141243571074)

Setelah hosted CI tersedia, jalankan dispatch produk terpisah dan review log runner, artifact dan status agregat. Ulangi baseline runtime dan security pada runner berkapasitas memadai. [Gate regresi Phase 5](migration-and-rollback.md#phase-5--matriks-regresi)

Rollback CI melalui PR revert ke workflow Phase 3. Pastikan required check kembali sesuai dengan workflow yang aktif, melalui review pemilik. Revert CI tidak menyentuh image rilis, Compose atau database.
