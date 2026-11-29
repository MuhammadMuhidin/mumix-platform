# Phase 2 — Dependensi dan base image

Phase 1 masuk `main` di `43b65613399b822dd590ec30793db9008e642488`. Ketiga SHA sumber tetap menjadi ancestor `main`.

## Perubahan

- Pin Node Bookworm pada seluruh Dockerfile Wedding yang memakainya, termasuk image migrasi. Digest adalah digest Node yang sudah dipakai stage build/operator Cash. Registry mengembalikan index yang sama untuk tag Wedding sebelum pin pada 29 November 2026. Referensi platform `linux/amd64` dan `linux/arm64` diperiksa. Cash tidak membutuhkan perubahan Dockerfile.
- Pin Node Alpine dan Nginx Landing ke digest yang tercatat pada build baseline. Tambahkan lockfile dari instalasi baseline dengan versi langsung yang sama. Docker selalu memakai `npm ci` dan cache instalasi khusus Landing. Langkah build menyalin pohon `astro.config.mjs`, `src`, `public` dan `tests` dari mount read-only dalam satu layer. Build/test tetap berjalan di image build dan image final hanya mengambil `dist` seperti sebelumnya. Secret `build_ca` bersifat opsional dan hanya dipakai saat instalasi paket.
- [Standar build container](../../infra/docker/README.md) mencatat base image yang bisa dipakai bersama dan alasan Alpine, Chainguard, PostgreSQL dan penyimpanan tetap mengikuti masing-masing produk.

## Bukti sebelum dan sesudah

| Pemeriksaan | Hasil |
| --- | --- |
| Landing pada host | Build dan tes `3/3` lulus sebelum/sesudah. `dist` kedua build host identik. `npm ci` memasang 208 entri dengan versi dan integritas sama. Enam entri pendukung WASM opsional yang ada pada instalasi tanpa lock tidak dipasang pada host ini. Versinya tetap tercatat di lockfile. Varian native `linux/amd64` dan `linux/arm64` tercakup di lockfile. |
| Landing pada Alpine | Dockerfile Phase 2 membangun image dan menjalankan 3 tes. Semua file statis Nginx identik dengan image Alpine Phase 1, termasuk HTML dan CSS. Health, root, ilustrasi, konfigurasi Nginx dan redirect `308` ber-query lulus dengan healthcheck yang mengabaikan proxy egress Cloud pada loopback. Dibandingkan pada platform yang sama karena build host glibc dan container musl memiliki output CSS yang berbeda. |
| Wedding dan Cash | Semua pemakaian Node Bookworm Wedding disetel ke digest yang sudah dipakai Cash. `docker buildx build --check` memvalidasi 12 kombinasi Dockerfile/context, meliputi enam build Wedding, empat context migrasi, Landing, dan Cash. Tag dan digest Node menghasilkan image ID serta hasil runtime non-root yang identik pada amd64 (Node `24.22.3`, OpenSSL `3.5.9`, glibc `2.36`). |

Compose, format volume, role, autentikasi, data, migrasi SQL, source aplikasi dan hardening runtime tetap mengikuti baseline. Semua `FROM` yang diubah di Wedding menunjuk image yang sama dengan tag pada saat verifikasi. Backend dan worker Wedding tetap berbagi image aplikasi. Tidak ada penggabungan paket, proyek Compose, kredensial, state, atau data lintas produk.

Tes pemilihan build, scanner registry, konfigurasi database, production guard dan render Compose Wedding lulus. Build Dockerfile migrasi Order yang utuh terhenti karena `ENOSPC`. Probe sementara dengan base dan lockfile yang sama berhasil memasang dependensi, menghasilkan Prisma Client `7.10.1`, dan mengemas schema engine. Docker tidak dapat membuat container offline karena ruang runner, sehingga pemeriksaan `prisma migrate diff` offline belum selesai. Probe ini tidak menjalankan migrasi pada database.

## Batas penerimaan dan rollback

Verifikasi penuh Wedding dan Cash, termasuk engine migrasi di stack lengkap, native media, integrasi DB/RLS, browser, isolasi serta rollback, masih mengikuti gate [audit](phase-0-audit.md). Temuan HIGH Dockerfile migrasi Wedding berasal dari baseline dan tetap tercatat. Jangan memulai peralihan production sampai pemeriksaan runtime dan persetujuan terpenuhi. Anotasi GitHub Actions pada baseline merge Phase 1 menyebut pembayaran akun atau batas pengeluaran. [Job GitHub Actions](https://github.com/MuhammadMuhidin/mumix-platform/actions/runs/46226647723/job/141233099907)

Untuk rollback build, gunakan checkout Phase 1 atau image rilis terakhir yang sudah diverifikasi. Pastikan scope produk dan histori schema sesuai runbook sebelum menjalankan rollback runtime. Tag tanpa digest bersifat mutable. Untuk mereproduksi versi sebelumnya, pakai digest baseline tercatat, dengan image rilis lama dan dependensi runtime produk masing-masing. [Runbook rollback](migration-and-rollback.md#runbook-rollback)
