# Laporan implementasi Phase 1

Basis spesifikasi adalah `main` pada `647261c`. Perubahan mencakup fondasi aplikasi, autentikasi, pengelolaan akun/paket, entitlement, portal identitas, audit dan karantina storage. Tidak ada seed komersial. Keputusan terkait harga, durasi, data anggota dan operasi produksi tetap milik pemilik produk.

## Matriks acceptance dan bukti

| AC | Perilaku yang dapat diperiksa | Bukti |
| --- | --- | --- |
| AC-01 | ADMIN membuat CUSTOMER dan tenant dalam satu transaksi. Database memeriksa kepemilikan tepat satu di akhir transaksi. Hanya dua nilai enum role. Kode onboarding/reset sekali pakai berlaku 30 menit. Suspend/reset mencabut sesi. | `tests/integration/lifecycle.test.ts`, `tests/e2e/foundation.spec.ts`, `scripts/verify-bootstrap.mjs` |
| AC-02 | Paket dapat diubah/diarsipkan. Setiap grant mencatat snapshot harga IDR eksak, durasi, rentang waktu dan aktor. Satu row current per tenant mencegah grant tumpang tindih. Riwayat event append-only. Perpanjangan memeriksa akhir periode yang dilihat admin untuk menolak pengulangan permintaan lama. | `tests/integration/lifecycle.test.ts`, `tests/security/expiry-race.test.ts` |
| AC-03 | Guard memverifikasi sesi server dalam transaksi, mengambil role/tenant dari database, memeriksa kepemilikan objek, memasang context lokal dan menambahkan filter tenant. Login DB control/publik ditolak untuk tabel profil dan audit tenant. | `tests/security/isolation.test.ts` mencakup PostgreSQL runtime, missing context, reuse satu koneksi A→B, BOLA baca/tulis, grant role, FK komposit |
| AC-04 | Resolver tunggal per namespace, canonical ASCII, daftar reserved terpusat di fungsi SQL, unique key global, tombstone dan lock permanen. Draft dan arsip tertutup. DTO anonim hanya nama dan slug. | Unit slug, integration race dua customer, penolakan rename dan penggunaan kembali, E2E HTTP |
| AC-13, fondasi | Argon2id, sesi opak, CSRF, CSP nonce, cookie host-only, rate limit PostgreSQL, RLS, staging objek privat. | Unit, security, HTTP E2E, MinIO ACL dan scan dependensi/secret. Upload pengguna dan pemeriksaan malware adalah gate fase bukti pembayaran. |
| AC-15, fondasi | Dependency terkunci, image dipin dengan digest, empat migrasi, bootstrap operator, fixture sintetis dan workflow PR berizin read-only. | `npm ci`, migrasi dari kosong dan incremental, penerapan ulang, `make test`, [.github/workflows/phase-1.yml](../.github/workflows/phase-1.yml) |

Alur akses mengikuti `handler → service → interactive transaction → principal → guard role/tenant → query terfilter + RLS`. Verifikasi publik melalui fungsi SQL dengan proyeksi minimal yang memeriksa status akun, status portal, lock slug dan entitlement berdasarkan jam database pada setiap request. Provider publik tidak memiliki akses SELECT tabel dasar.

## Keputusan teknis dan semantik

- Password memakai Argon2id dengan memori 64 MiB, tiga iterasi dan paralelisme satu. Satu pengukuran hash pada mesin uji memerlukan 145 ms. Ulangi benchmark di VPS sasaran. Token acak 256 bit disimpan sebagai digest SHA-256. Batas idle sesi 30 menit dan absolut 12 jam. Rotasi mencabut token sebelumnya dan mempertahankan tenggat absolut. Login, redeem, rotate, logout, suspend dan reset memakai pemeriksaan server.
- Formulir mutasi meminta token CSRF, mengirim header khusus dan JSON, lalu server membandingkan cookie dan token serta memeriksa origin persis. Batas body 8 KiB. Sesi serta kode tidak dikirim lewat URL. Log HTTP berisi request ID, status, metode dan latensi.
- State PENDING merupakan ketiadaan grant. ACTIVE memerlukan akun aktif dan interval waktu yang valid. EXPIRED mempertahankan baca/ekspor privat. REVOKED menutup mutasi dan portal. SUSPENDED mencabut sesi, memblokir login serta akses publik. RESTORE memerlukan login baru. ARCHIVED terminal bagi portal. Semua slug yang pernah disimpan dicadangkan, termasuk slug draft yang diganti.
- `cash_migrator` memiliki schema. `cash_control`, `cash_tenant`, `cash_public` memakai pool terpisah. Role aplikasi ADMIN menuju control plane saja. RLS FORCE melindungi tabel tenant-owned. FK komposit mengikat profil dan aktor audit ke tenant. Fungsi resolver dan verifikasi sesi menggunakan fixed search_path dengan EXECUTE eksplisit. Context PostgreSQL merupakan pertahanan tambahan apabila aplikasi bekerja sesuai kontrak. Kompromi proses aplikasi yang memegang tiga kredensial runtime tetap merupakan risiko.
- Pembuatan akun, reset, status langganan, snapshot, dan audit terkait berada dalam transaksi. Lock akun lalu tenant menyelaraskan pencabutan/perpanjangan dan mutasi portal. RLS memeriksa kembali hak tulis berdasarkan waktu database saat statement berjalan. Tidak ada job berkala untuk menandai expiry.
- Object storage memakai SDK S3 dengan endpoint MinIO. Dua registry upstream menolak pull saat implementasi. Development memakai build Coollabs dari rilis upstream MinIO `RELEASE.2025-10-15T17-29-55Z`, dipin berdasarkan digest. Identitas aplikasi hanya boleh menulis prefix karantina. Tidak ada endpoint unduh/unggah, URL bertanda tangan atau file publik.
- Referensi Kas Amarta diperiksa pada `lib/adminSession.js` di revisi yang disebut dalam [referensi migrasi](migration-reference.md). Konsep random token dan hash at rest dipetakan ke `modules/auth` serta pengujian sesi AC-01/13. Implementasi baru memakai PostgreSQL/Prisma, dua role, context tenant dan CSRF. Tidak ada kode, aset, kredensial atau data operasional yang diimpor.

## Verifikasi lokal

Environment pengujian menggunakan Node 24.22.3, npm 11.19.1, Next.js 16.4.6, Prisma 7.10.1, PostgreSQL 17.12, MinIO nyata dan Chromium 156.0.8078.79. Perintah reproduksi lengkap ada di [README](../README.md).

| Pemeriksaan | Hasil teramati |
| --- | --- |
| Instalasi dari lockfile | `npm ci` selesai, Prisma Client dihasilkan |
| Database | Empat migrasi diterapkan pada database kosong. Database uji lain menerima tambahan migration setelah memiliki data. Penerapan ulang pada database verifikasi mengembalikan **No pending migrations**. |
| Bootstrap/reset operator | Bootstrap pertama berhasil, bootstrap kedua ditolak, reset menghasilkan token sekali pakai serta dua event audit yang diharapkan |
| Lint dan typecheck | ESLint tanpa warning dan `tsc --noEmit` lulus |
| Unit | 4 lulus |
| Integration | 3 lulus pada PostgreSQL dan MinIO nyata |
| Security | 4 lulus, termasuk mutasi yang tertahan lock sampai entitlement berakhir |
| Production build | Bundle Next.js standalone berhasil dibuat |
| E2E | 2 skenario Chromium lulus. Alur admin memakai viewport 1440×900 dan alur customer 390×844. |
| SCA dan secret scan | `npm audit --audit-level=high` melaporkan 0 vulnerability. Gitleaks 8.30.1 memindai sumber terdaftar tanpa temuan. ESLint juga memblokir API raw SQL unsafe, eval dan sink HTML berbahaya. |

Temuan selama implementasi: inisialisasi DB pada container memerlukan skrip yang dapat dibaca pengguna postgres. MinIO internal memerlukan bypass proxy untuk hostname layanan. Lock langsung pada tabel tenant dari role control ditolak PostgreSQL. Aplikasi sekarang memakai fungsi lock terbatas dan mempertahankan pembatasan grant. E2E menggunakan server standalone dan fixture bootstrap yang independen dari loader Prisma milik aplikasi.

## Status CI dan smoke

GitHub menandai job `verify` pada PR #3 gagal sebelum runner memulai langkah pertama. Anotasi menyebut pembayaran akun gagal atau spending limit perlu dinaikkan. Pengaturan billing memerlukan tindakan pemilik akun. Setelah runner tersedia, jalankan ulang workflow untuk mendapatkan hasil build image frontend dan pemindaian Trivy. Kedua pemeriksaan tersebut belum dijalankan. [Job dan anotasi GitHub Actions](https://github.com/MuhammadMuhidin/mumix-cash/actions/runs/45827026088/job/139933710915)

Smoke lokal sesudah build menjalankan bundle standalone dengan role runtime. Endpoint `/api/health/live` dan `/api/health/ready` keduanya mengembalikan HTTP 200 dengan status `ok`. Readiness memeriksa ketiga role database dan layanan MinIO.

## Batas rilis dan item terbuka

- Untuk review ASVS 5.0 Level 2, bukti fase ini mencakup sebagian V3 Web Frontend, V6 Authentication, V7 Session Management dan V8 Authorization. Rate limit IP memakai bucket bersama sampai trusted ingress menimpa header IP. Uji beban, kebijakan retensi audit/rate windows serta keputusan MFA admin perlu dituntaskan sebelum produksi.
- Build aplikasi dan browser suite lokal memakai bundle standalone di host. Build image frontend dan scan Trivy HIGH/CRITICAL ditetapkan sebagai gate runner CI. Dukungan upstream MinIO komunitas dan advisory pada image penyimpanan perlu ditinjau pemilik/operator sebelum memakai data nyata.
- Finance, upload bukti dan scanner, laporan transaksi, attestasi aksesibilitas, TLS/domain produksi, backup terenkripsi off-host, restore drill, RPO/RTO dan review keamanan independen menunggu fase terkait. Nama/status anggota tidak disimpan atau diterbitkan pada fase ini.
- Migrasi awal bersifat aditif terhadap baseline dokumentasi. Untuk masalah schema, pertahankan snapshot dan volume, evaluasi kompatibilitas aplikasi sebelumnya, lalu siapkan migrasi perbaikan maju. Hindari reset atau rollback yang membuang data. Tidak ada deployment maupun aturan auto-merge di workflow.
