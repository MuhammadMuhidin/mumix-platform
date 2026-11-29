# Verifikasi deployment Phase 5

**Rilis produksi terblokir.** Drill lokal selesai dengan data sintetis pada 28 November 2026. Keputusan pemilik, review independen, pemindaian image dan CI hosted masih menjadi gate. PR tidak mengubah schema bisnis dan tidak mengakses VPS produksi.

| Gate | Hasil aktual |
|---|---|
| Regresi | `make test` meluluskan 5 unit, 15 integrasi PostgreSQL/MinIO, 8 keamanan dan 6 E2E Chromium, tanpa skip. Suite dijalankan pada checkpoint awal. Setelah perubahan probe, lint dan typecheck diulang dan lulus. |
| Build | Dockerfile menghasilkan runtime non-root 206 MB dan operator 519 MB pada `f904fda`. Kedua target terbangun dengan BuildKit. Langkah `make update` menggunakan image lokal bertag SHA. |
| Deploy kosong dan update | PostgreSQL menerima ketujuh migrasi Prisma. Liveness dan readiness HTTP 200. Dua update berurutan mempertahankan ID container frontend. Docker inspect menunjukkan nol host port untuk PostgreSQL dan MinIO. Percobaan update saat lock dipegang ditolak. |
| Restart dan persistensi | MinIO dihentikan: readiness 503, liveness 200. Sesudah MinIO kembali, restart PostgreSQL dan frontend memulihkan readiness. Saldo sintetis 9.007.199.254.740.993 rupiah tetap eksak pada volume yang sama. |
| Backup terenkripsi | Dump dan objek berhasil dikemas dengan GPG, dikirim melalui SFTP dan diunduh balik untuk pemeriksaan SHA-256. Backup kedua berhasil sebelum migrasi upgrade. |
| Restore terisolasi | Setelah container sumber dilepas dan volumenya dipertahankan, restore ke project dan volume baru berhasil. Histori Prisma serta fingerprint jumlah entri dan saldo per tenant cocok. Objek sintetis dibaca ulang dari MinIO dan tipe serta SHA-256 cocok. Restore kedua ke target yang telah terisi ditolak. Fixture restore berisi saldo awal dan objek karantina. Pembayaran dan reversal juga diuji pada suite integrasi terpisah. |
| Rollback dan upgrade | Dua rilis fixture dengan schema identik digunakan untuk membuktikan rollback ke ID image sebelumnya. Migrasi aditif kedelapan pada checkout sementara diterapkan pada DB berisi saldo sintetis. Rollback ke schema sebelumnya ditolak dan saldo diverifikasi lagi. |
| Ingress | Caddy 2.10.2 menerima vhost melalui `caddy validate`. DNS, penerbitan sertifikat publik dan cutover belum diuji. |
| CI/CD dan keamanan | GitHub membuat check PR tetapi menolak memulai runner karena billing/spending limit. Tidak ada paket rilis dari workflow hosted. Audit kedua lockfile dan Gitleaks lulus. Trivy melaporkan 311 HIGH dan 14 CRITICAL pada tiga image. [Run GitHub](https://github.com/MuhammadMuhidin/mumix-cash/actions/runs/46098209582) · [Hasil pemindaian](phase-5-security.md) |

## Batas bukti dan reproduksi

Mesin lokal menggunakan Docker 29.9.2, Compose 2.40.3 dan driver VFS dengan disk 7,9 GiB. Percobaan awal kehabisan ruang saat VFS menyalin layer. Kedua image rilis asli dibangun dan dipindai. Untuk menjalankan seluruh drill, salinan filesystem dari digest PostgreSQL, MinIO, ClamAV dan image operator dipadatkan. Library beberapa container uji dipasang read-only dari tmpfs. Image frontend memakai filesystem runtime hasil build. Override tersebut hanya dipakai pada project drill lokal. Server SFTP merupakan proses terpisah di loopback. Latihan ini belum membuktikan ketahanan terhadap kehilangan seluruh VPS.

Probe awal memakai curl yang tidak tersedia pada image MinIO. Drill juga menemukan restart frontend sesudah backup bergantung pada container init sekali jalan dan koneksi dapat ditutup sementara selama restart. Perbaikan diuji pada project yang sama dengan mempertahankan volume. Bagian akhir drill berjalan pada kode operasi `298d4af` dan dua revisi fixture di clone sementara. Tidak ada migrasi fixture pada riwayat migration aplikasi.

Untuk mengulang dari checkout bersih, siapkan Linux x86-64, Docker/Compose, Node 24, Python 3.11+, Chromium, GnuPG, OpenSSH dan rclone, lalu jalankan:

```sh
npm ci
npm exec -- playwright install --with-deps chromium
make test
make build
bash tests/ops/drill.sh
make security
```

## Status acceptance criteria

| ID | Status dan keputusan |
|---|---|
| AC-15 | Instalasi kosong, upgrade berisi data, build dan regresi lokal lulus. CI hijau menunggu runner. |
| AC-16 | Deploy, privasi network, isolasi volume, restart, update dan rollback diuji pada Compose dengan penyesuaian VFS di atas. Verifikasi seluruh digest secara bersamaan di runner standar masih terbuka. |
| AC-17 | Enkripsi, transfer SFTP, restore terisolasi dan rekonsiliasi lokal lulus. Tujuan fisik off-host, ukuran data representatif serta persetujuan RPO/RTO masih terbuka. |
| AC-18 | Harga, retensi/privasi, kuota, RPO/RTO, DNS dan MFA admin tercatat dan menunggu keputusan pemilik. [Daftar keputusan](business-process.md) |
| AC-19 | Diff Phase 5 menambah tooling operasi dan fixture sintetis. Tidak ada pengambilan source, data, aset, atau secret Kas Amarta pada fase ini. Pemetaan konsep serta batas penggunaan dari fase sebelumnya tetap berlaku. [Referensi dan atribusi](migration-reference.md) |
| AC-20 | README, command operator, bukti uji, batas lingkungan dan prosedur pemulihan tersedia. Review independen sebelum peluncuran masih terbuka. [Runbook](operations.md) |
