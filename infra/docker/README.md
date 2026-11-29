# Standar build container MUMIX

| Penggunaan | Image dan digest |
| --- | --- |
| Build dan runtime Node Wedding, termasuk image migrasi | `node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530` |
| Stage Node untuk build dan operator Cash | `node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530` |
| Build Landing | `node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5` |
| Runtime Landing | `nginx:stable-alpine@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3` |

Docker dapat memakai layer yang sama untuk digest Node Bookworm pada platform yang sama. Setiap Dockerfile menyimpan pin agar produk tetap dapat dibangun dari context masing-masing. Cache package tetap terpisah per produk. Wedding berbagi cache pnpm di dalam produk dan memakai image backend yang sama untuk backend dan worker. Instalasi memakai `npm ci` di Landing/Cash dan `pnpm install --frozen-lockfile` pada CI Wedding. Simpan lockfile per produk atau per service sesuai baseline.

Landing memakai Node Alpine (musl) saat build dan Nginx saat runtime. Cash memakai runtime Chainguard `glibc-dynamic` dengan user `65532:65532`. Wedding memakai runtime Bookworm, termasuk ffmpeg pada backend dan worker. PostgreSQL 16 Alpine di Wedding, PostgreSQL 17 Bookworm di Cash, distribusi MinIO masing-masing, Redis dan ClamAV mengikuti baseline produk. Layer base dan cache build menyimpan artefak build. State runtime berada di service dan volume masing-masing.

Untuk perubahan pin berikutnya, catat manifest platform yang digunakan, lalu uji native modules, engine Prisma, build, startup dan hardening pada produk yang memakai image tersebut. Pertahankan context build mandiri dan image rilis terdahulu untuk rollback.
