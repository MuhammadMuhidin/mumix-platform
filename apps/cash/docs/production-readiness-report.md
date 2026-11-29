# Audit independen kesiapan produksi Mumix Cash

**Keputusan 28 November 2026 — NO-GO.** Dua image layanan yang dipin memuat **13 temuan CRITICAL dan 267 HIGH**. CI GitHub gagal sebelum menjalankan langkah pertama. Pasangan image aplikasi dan operator kandidat, rollback biner pada stack lengkap, pemulihan setelah kehilangan host, serta keputusan privasi dan autentikasi masih menghalangi rilis.

Audit dimulai dari `main` pada `c936c678e468d681ee1a989be3d61540f3f335c9`. Revisi implementasi setelah hardening adalah `a3a561032d1006841e95e175c38630bb83ea1741`. Matriks di bawah menilai kandidat setelah perbaikan. Dari 20 kriteria, **14 PASS, 2 FAIL, 4 BLOCKED**. Pada data sintetis, pemulihan mempertahankan 38 entri ledger, 17 pembayaran dan 38 alokasi dengan nol selisih. [Pull request audit](https://github.com/MuhammadMuhidin/mumix-cash/pull/8)

## Lingkup dan metode

Membaca `AGENTS.md` dan seluruh dokumentasi awal dalam `docs/`, termasuk CSV 325 baris advisory. Membandingkan BP-01–07, desain data, SEC-01–09, UI/UX, runbook dan AC dengan route, service, query, migration, grant database, kebijakan bucket, workflow dan alat operator. Klaim fase terdahulu dipakai sebagai titik pemeriksaan. Hasil eksekusi baru, inspeksi sumber serta batas tiap bukti dicatat terpisah.

Pengujian memakai akun, nama, berkas dan transaksi sintetis. Stack aplikasi meliputi Node 24.22.3, PostgreSQL 17.12, MinIO dan ClamAV dari digest Compose, serta Chromium 156.0.8078.79. Putaran pertama memakai PostgreSQL dan MinIO di Docker. Scanner dijalankan di loopback dengan executable, pustaka, CA dan signature dari image yang dipin. Pengulangan akhir memakai binary PostgreSQL/MinIO dari digest yang sama dengan cluster dan bucket kosong. Bundle browser memakai server Next standalone. Restore memakai container dan volume baru. Seluruh perubahan operasional terjadi pada fixture lokal.

## Matriks acceptance criteria

| ID | Status | Bukti aktual dan batas keputusan |
|---|---|---|
| AC-01 | PASS | Bootstrap pada DB kosong menolak ADMIN kedua. E2E membuat CUSTOMER beserta kas, menukar kode, mereset, menghentikan dan memulihkan akun. Sesi lama ditolak. Enum dan route diperiksa, endpoint registrasi menghasilkan 404. |
| AC-02 | PASS | Suite lifecycle menjalankan aktivasi manual, snapshot harga/durasi, perpanjangan dengan akhir yang diharapkan, expiry, revoke dan suspend. ADMIN menerima 403 pada fungsi keuangan/ekspor privat. |
| AC-03 | PASS | Koneksi runtime aktual control, tenant dan public menguji privilege, konteks kosong, pemakaian ulang koneksi, FK komposit serta penolakan baca/tulis lintas tenant. |
| AC-04 | PASS | Uji race slug, nama terlarang, tombstone draf, kunci setelah publikasi dan arsip lulus. E2E memverifikasi URL kanonis dan 404 untuk root serta pemisah terenkode. |
| AC-05 | PASS | Saldo awal Rp9.007.199.254.740.993 tetap eksak. Uji pemasukan/pengeluaran, cutoff, opening ganda, reversal, larangan update/delete dan rollback saat audit gagal lulus. |
| AC-06 | PASS | Kalender termasuk Februari kabisat, anggota keluar/masuk kembali, snapshot tarif dan bulan tanpa pembayaran diuji. Regresi baru mempertahankan tagihan batal dan snapshot historisnya tanpa menagih ulang. |
| AC-07 | PASS | Satu pembayaran melunasi beberapa periode anggota yang sama. Uji membandingkan total alokasi, snapshot, ledger, tanggal dana dan audit serta memeriksa rollback kegagalan parsial. |
| AC-08 | PASS | E2E unggah dan approve, integrasi pending/reject, revocation, pengiriman ulang, konflik dan verifikasi scanner asli lulus. Akses objek anonim ditolak. Pengiriman bukti sendiri menghasilkan nol pembayaran. |
| AC-09 | PASS | Dua sesi, key sama/berbeda, reversal bersaing dan retry diuji. Reversal membuka seluruh tagihan tepat sekali. Rekonsiliasi mendeteksi fixture timpang sebelum commit dan menolak commit tersebut. |
| AC-10 | PASS | Preview dan DTO anonim dibandingkan sebelum/sesudah perubahan visibilitas, expiry dan suspensi. HTML publik, termasuk payload yang disematkan, JSON, CSV dan teks PDF diperiksa dengan penanda privat. |
| AC-11 | PASS | Dashboard dan laporan berbagi kalkulasi. Periode dan saldo lintas bulan, CSV dengan awalan formula, angka di atas presisi Excel, otorisasi serta unduhan PDF/CSV diverifikasi. Teks PDF publik dan privat memuat saldo Rp200.000; penanda catatan privat hanya muncul di versi privat. |
| AC-12 | BLOCKED | Pemisahan audit ADMIN/tenant dan penolakan delete audit lulus. Log PostgreSQL setelah hardening tetap mencatat error tanpa DETAIL, STATEMENT atau penanda privat pada sampel uji. Redaksi dan hak baca sepanjang ingress, collector serta log operator produksi belum dibuktikan. |
| AC-13 | FAIL | Cookie, CSRF, rate limit, upload dan guard lulus pada permukaan yang diuji. Pemindaian baru menemukan HIGH/CRITICAL. Login satu faktor dan beberapa kontrol sandi juga belum memenuhi target L2. |
| AC-14 | PASS | Enam skenario Chromium selesai. Inspeksi visual, keyboard, dialog, keadaan kosong/sibuk, submit, unduhan, axe dan pemeriksaan overflow dilakukan pada viewport 390×844 dan 1440×900. |
| AC-15 | FAIL | Instalasi terkunci, delapan migrasi pada DB kosong, bootstrap, upgrade berisi data dan penerapan ulang lulus. Check GitHub berstatus failure dengan nol langkah runner. Build image lokal terhenti karena kapasitas disk. |
| AC-16 | BLOCKED | Compose menjalankan DB/storage terisolasi saat restore. Aplikasi standalone lulus smoke. Bukti deploy/update/rollback **bersama semua image kandidat** belum tersedia. |
| AC-17 | BLOCKED | GPG, transfer dan pembacaan ulang SFTP, restore bucket/DB dan rekonsiliasi lulus. Endpoint SFTP latihan berbagi host. Pengujian tujuan fisik independen, volume representatif serta RPO/RTO yang disahkan masih terbuka. |
| AC-18 | BLOCKED | Daftar keputusan bisnis dan operasional tidak memiliki persetujuan pemilik. Notice privasi, retensi dan MFA termasuk penghalang rilis. |
| AC-19 | PASS | Membandingkan 174 blob Git pada baseline dengan 293 blob pada tree referensi yang dipin. Tidak ada blob identik. Tidak ditemukan berkas lisensi pada tree referensi. Mapping konsep dan atribusi diperiksa, fixture/domain sintetis dan asal aset ditinjau. Perbandingan hash mendeteksi salinan utuh; keputusan memakai kode/asset referensi di kemudian hari perlu pemeriksaan hak tersendiri. |
| AC-20 | PASS | README dan runbook diperbarui untuk pembatalan, IAM, migrasi dan recovery. Perintah dan keterbatasan yang diuji tercatat di sini. Review dilakukan dari checkout baru terhadap main. Persetujuan rilis tetap pada pemilik. |

## Keamanan dan privasi

| Severity | Temuan | Disposisi |
|---|---|---|
| CRITICAL / HIGH | Trivy 0.76.2 memindai platform linux/amd64 dari registry pada digest Compose. MinIO menghasilkan 9 CRITICAL dan 126 HIGH. PostgreSQL menghasilkan 4 CRITICAL dan 141 HIGH. ClamAV menghasilkan 0/0. | **Terbuka.** 280 baris paket/advisory, termasuk advisory yang mengenai lebih dari satu paket atau binary. Hasil baru cocok dengan 280 baris layanan pada CSV lama untuk paket, versi, advisory, severity dan versi perbaikan. Contoh pada MinIO mencakup CVE-2026-33322 dan CVE-2026-33419. |
| HIGH | Pasangan runtime/operator kandidat belum lolos pemindaian image. Pemindaian operator Phase 5 pada image berbeda mencatat 1 CRITICAL dan 44 HIGH. | **Terbuka.** Hitungan historis operator dikeluarkan dari total 280. Digest tag upstream PostgreSQL Bookworm dan Node Bookworm diperiksa dan masih sama dengan pin. 32 baris PostgreSQL dan 129 MinIO menyebut versi perbaikan komponen. Bangun kandidat baru, pindai dan validasi upgrade serta restore sebelum memilih digest pengganti. |
| HIGH | ADMIN dan CUSTOMER dapat masuk dengan satu faktor. Reset mencabut sesi, tetapi kepemilikan kode via kanal privat dan recovery faktor kedua memerlukan kebijakan. | **Terbuka.** Pemilik keamanan perlu menentukan cakupan faktor, enrollment, step-up dan pemulihan sebelum rilis. |
| HIGH, operasional | Pada main, Compose dapat merekonsiliasi service data sebelum backup pra-upgrade. Volume yang hilang juga bisa dibuat ulang saat menjalankan update. | **Diperbaiki.** Preflight menolak volume hilang dan memeriksa schema serta referensi image lama sebelum penggantian. Kondisi ulang sesudah migrasi sukses diuji. Perintah Docker dan Compose memakai lingkungan operator yang sama. Drill lengkap pasangan rilis tetap dibutuhkan. |
| MEDIUM | Log error PostgreSQL standar dapat menyertakan SQL dan detail baris. Respons statis dan penolakan awal URL tidak melalui semua header pada proxy aplikasi. | **Diperbaiki dalam repo.** Konfigurasi membatasi detail SQL dan parameter. Regresi memeriksa nilai pada DB, header JS statis, respons 404 dan HTML. Verifikasi collector serta proxy produksi tetap terbuka. |
| MEDIUM | Filter bebas pada dashboard privat memakai GET. Nama, kode anggota atau potongan catatan yang diketik dapat tertinggal dalam URL/riwayat perangkat dan log perantara. | **Terbuka.** HTML memakai no-store dan no-referrer. Perubahan lintas daftar, paginasi, tautan lama dan API membutuhkan rancangan pencarian tanpa informasi privat di URL. Belum ada bukti kebocoran kepada pengunjung anonim. |
| MEDIUM | Proses reset saat ini bergantung pada admin. Pemeriksaan sandi umum/bocor, perubahan mandiri dengan sandi lama dan daftar sesi pengguna belum tersedia. S3/DB/scanner memakai transport internal tanpa TLS pada bridge satu host. | **Terbuka.** Pemilik keamanan perlu meninjau perubahan alur akun, sumber daftar sandi dan arsitektur transport/kunci. Akun sementara pada bootstrap tidak memiliki password bawaan. |
| MEDIUM | Role storage sebelumnya dapat menulis prefix karantina yang tidak digunakan oleh alur bukti aktual. HTTP 412 saat retry penyimpanan sebelumnya dianggap sukses tanpa membandingkan objek lama. | **Diperbaiki.** Hanya prefix receipts/proofs mendapat grant aplikasi. Test aktual menolak penulisan ke prefix lama serta baca anonim. Panjang dan digest objek yang sudah ada wajib cocok sebelum DB menyelesaikan reservasi. |
| LOW / operasional | Bootstrap PG pada checkout dengan umask 077 gagal membaca skrip init. Readiness main juga hanya mengecek keberadaan tabel reporting. | **Diperbaiki.** Entrypoint memasang skrip bootstrap dengan mode baca/eksekusi sebelum berpindah ke user postgres. Readiness dari bundle baru memberi 503 pada schema tujuh migrasi dan 200 pada schema delapan. |

Matriks pendamping mencantumkan seluruh 253 ID Level 1 dan 2 dalam ASVS 5.0.0. Hasilnya 51 PASS, 13 FAIL, 26 BLOCKED dan 163 NOT RUN. Setiap baris memuat lingkup bukti atau sebab verifikasinya terbuka. JWT mandiri, OAuth/OIDC dan WebRTC termasuk NOT RUN karena fitur tersebut tidak digunakan. Kontrol yang hanya memiliki bukti parsial tetap terbuka. Hasil ini belum memenuhi ASVS Level 2. [Matriks ASVS audit](production-readiness-asvs.csv) · [Standar OWASP yang digunakan](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv) · [Inventaris advisory per paket](phase-5-findings.csv)

Pada permukaan privat dan publik, pemeriksaan mencakup proyeksi field, metadata robots, header cache/referrer, PDF dan CSV, akses anonim ke bucket dan penolakan ADMIN pada keuangan privat. Download bukti melewati otorisasi, verifikasi digest dan scan. Pemeriksaan source tidak menemukan penerbitan signed URL ke browser. Kueri memakai Prisma atau SQL terparameterisasi dengan pilihan urutan tetap. Uji RLS dijalankan dengan rol runtime non-owner dan tanpa BYPASSRLS, termasuk context kosong serta reuse koneksi. IAM storage berlaku per aplikasi. Pemisahan pelanggan untuk akses file bergantung pada guard dan key tenant di backend.

## Integritas finansial dan database

Pada main, tagihan yang keliru dapat terus muncul sebagai tunggakan setelah pembayaran dibalik. BP-04 memerlukan pembatalan dengan histori yang tetap dapat diaudit. Perbaikan menyimpan waktu pembatalan, memakai lock tenant, melarang pembatalan tagihan lunas, mencabut kode unggah dan menolak pembayaran berikutnya. Snapshot asli tetap terlihat sebagai **Dibatalkan**. Agregat dashboard, rekap tahunan serta laporan privat/publik mengeluarkannya dari total tagihan. Uji dua sesi mengulang key yang sama. Generation berulang menghasilkan nol tagihan pengganti. Reversal pembayaran, pembatalan dan retry menghasilkan nol selisih.

Audit mengikuti satuan rupiah dari input, BIGINT, agregat NUMERIC, string JSON, sampai CSV/PDF. Pembayaran multi-periode mengunci invoice dalam urutan stabil, menghitung nominal dari snapshot, membuat alokasi, satu posting ledger dan audit dalam satu transaksi. FK komposit mempertahankan kepemilikan tenant/anggota. Constraint deferred memeriksa hasil pada commit. Uji kegagalan setelah insert dan saat audit memastikan seluruh mutasi dibatalkan. Pengujian juga mencakup membership nonaktif, perubahan tarif, expiry saat menunggu lock, reversal ganda, approval bersaing dan bukti yang ditolak.

Ketujuh migrasi dasar diterapkan sebelum suite main dijalankan. Setelah migrasi kedelapan, jumlah entri dan saldo bertanda per tenant persis sama untuk lima tenant dengan ledger pada fixture upgrade. Migrasi ulang melaporkan nol pending. Cluster kosong kedua menerima kedelapan migrasi serta bootstrap sekali pakai. Semua checksum SQL diperiksa. Validasi constraint baru membaca tabel invoice, dengan `lock_timeout` lima detik. Durasi pada ukuran produksi belum diukur. Rollback ke aplikasi lama sesudah menggunakan status VOID berisiko menghitung kembali tagihan batal. Pertahankan schema dan histori, gunakan perbaikan maju. [Runbook migrasi dan rollback](operations.md)

Pada fixture kecil, EXPLAIN ANALYZE sebagai cash_tenant mengukur 0,077 ms untuk halaman ledger berurutan dan 0,858 ms untuk pencarian mismatch pada view rekonsiliasi. Ini hanya sampel lokal. Pencarian substring, OFFSET besar, SUM historis dan serialisasi writer per tenant perlu pengujian kapasitas pada distribusi data yang representatif.

## Arsitektur, infrastruktur dan pemulihan

Monolit tetap memisahkan control plane, transaksi kas dan projection publik melalui tiga koneksi database. Route mengirim command tervalidasi ke service. Jalur posting dan laporan memakai kalkulasi bersama. Penghapusan adapter karantina yang hanya dipanggil fixture menghilangkan dependensi storage pada guard autentikasi. Test storage sekarang melewati fungsi lampiran sebenarnya dan tetap menguji penolakan ADMIN serta pembacaan anonim.

Dockerfile memakai target operator dan runtime yang berbeda, cache npm, BuildKit secret untuk CA, image berdigest dan proses runtime non-root. Compose produksi menempatkan PostgreSQL/MinIO di network internal, membatasi frontend ke loopback, mengatur filesystem frontend read-only serta volume per project. Workflow PR dan dispatch main memiliki izin baca dan memaketkan rilis setelah rangkaian verifikasi. Pada audit ini GitHub mengembalikan check gagal, tanpa runner atau langkah yang dijalankan. Anotasi menyebut pembayaran akun atau spending limit. [Job CI audit](https://github.com/MuhammadMuhidin/mumix-cash/actions/runs/46124042747/job/140914538776)

Untuk drill pemulihan, writer dihentikan dan fungsi backup repository mengambil dump serta inventaris objek privat dari stack sintetis. GPG mengenkripsi arsip. SFTP melakukan upload, unduh balik, pemeriksaan digest dan rename. Dengan kedua service sumber offline dan volume sumber dipertahankan, perintah restore operator membuat PostgreSQL dan MinIO pada project/volume lain. Semua referensi berkas, digest, MIME, histori migration dan fingerprint ledger cocok. Percobaan restore kedua ke tujuan yang terisi ditolak.

| Data pada sumber dan hasil restore | Nilai yang cocok |
|---|---:|
| Entri ledger, termasuk reversal | 38 |
| Entri reversal | 9 |
| Pembayaran / alokasi | 17 / 38 |
| Tagihan VOID | 2 |
| Receipt tersimpan / bukti pembayaran siap | 1 / 5 |
| Pembayaran dengan selisih rekonsiliasi | 0 |

Drill ini menguji data hasil alur bisnis, termasuk proof dan reversal. SFTP tujuan berada di loopback. Volume terenkripsi produksi, kehilangan seluruh node, ketersediaan escrow key, jadwal timer dan pemanggilan on-call belum diuji. Pemulihan DB/storage ini tidak membuktikan rollback frontend kandidat.

## Verifikasi otomatis dan visual

| Perintah atau pemeriksaan | Hasil audit |
|---|---|
| `npm ci`, Node 24.22.3 | PASS. Lockfile terpasang, Prisma Client tergenerasi. npm memberi peringatan dukungan ESLint 9 dan deklarasi install scripts. |
| `npm run lint`, `npm run typecheck`, `npm run build` | PASS. Build standalone dan pemeriksaan tipe memakai revisi hardening. |
| `npm run test:unit` | PASS, 5/5. |
| `sh infra/local.sh test npm run test:integration` | PASS, 17/17, mencakup tagihan batal, snapshot, file dan retry objek yang berbeda isi. |
| `sh infra/local.sh test npm run test:security` | PASS, 8/8, mencakup RLS, role, sesi, limit dan race. |
| `sh infra/local.sh test npm run test:e2e` | PASS, 6/6 pada Chromium. Seluruh suite Node/Playwright di atas selesai tanpa skip. |
| `python3 -m unittest discover -s tests/ops` | PASS, 3/3. Preflight upgrade, volume/container hilang, retry setelah migrasi serta pilihan daemon Docker. Ini uji keputusan operator dengan mock. |
| Baseline main sebelum perubahan | 5 unit, 8 keamanan dan 5 pengujian integrasi pembayaran dijalankan. Regresi lengkap di atas dijalankan pada kandidat. |
| Bootstrap, checksum, migrasi, health | PASS untuk bootstrap/reset, DB kosong, upgrade berisi data, checksum delapan SQL, serta readiness aktual 503/200 sebelum/sesudah schema lengkap. |
| `npm audit --audit-level=high` untuk aplikasi dan `--prefix infra/operator` | PASS. Dua lockfile menghasilkan nol advisory npm pada waktu audit. |
| `sh infra/secret-scan.sh` | PASS. Gitleaks 8.30.1 memeriksa sumber terlacak dengan redaksi. |
| Trivy pada tiga digest layanan | FAIL. 267 HIGH, 13 CRITICAL. Tidak ada suppression. |
| `BUILD_CA="$CODEX_PROXY_CERT" make build` lokal | BLOCKED. BuildKit pada driver VFS dan filesystem 7,9 GiB menerima ENOSPC saat npm ci di target operator. Target runtime belum dicapai pada build tersebut. |
| Scan image runtime/operator dan `bash tests/ops/drill.sh` lengkap pada pasangan kandidat | NOT RUN. Kedua image kandidat belum tersedia. Drill restore terpisah di atas berhasil. |
| CI hosted dan paket rilis | FAIL pada check PR akibat billing/spending limit; nol langkah eksekusi. |

Playwright mengambil 56 tangkapan halaman dan dialog pada dua viewport, serta empat tangkapan ringkasan, pembayaran dan verifikasi. Inspeksi visual mencakup landing, login, enam bagian ADMIN, navigasi CUSTOMER, kas, anggota, iuran, tagihan, pembayaran, audit, pengaturan dan portal. Pada mobile navigasi membungkus, formulir dan konfirmasi dapat dijangkau, dan tabel laporan menggulir di dalam area tabel. Ringkasan kas dan portal tetap membedakan nominal, status dan periode pada desktop. Axe, fokus keyboard, Escape, keadaan sibuk dan pemeriksaan lebar dokumen dijalankan pada skenario yang tercantum dalam suite. Pengujian manual pembaca layar, perangkat fisik, Safari dan Firefox belum dilakukan. [Cuplikan browser pada data sintetis](production-readiness-visual.webp)

Untuk mengulang pada runner Linux dengan kapasitas memadai, jalankan dari checkout bersih dan gunakan volume/credential uji baru. Angka RPO/RTO serta operasi rilis produksi memerlukan persetujuan terpisah.

```sh
npm ci
npm exec -- playwright install --with-deps chromium
make migrate
TEST_FIXTURES=synthetic-local sh infra/local.sh operator node scripts/verify-bootstrap.mjs
make test
make build
bash tests/ops/drill.sh
make security
```

## Keputusan yang masih diperlukan

| Penanggung jawab | Bukti untuk membuka gate |
|---|---|
| Produk dan penanggung jawab privasi | Setujui paket/durasi/harga, dasar publikasi, notice, retensi DB/objek/log/backup, serta mekanisme ekspor/penghapusan dan akun suspended. Tetapkan perlakuan pencarian privat pada perangkat bersama. |
| Keamanan | Pilih faktor dan recovery untuk ADMIN serta kebijakan CUSTOMER, kebijakan sandi dan sumber pengecekan, alur ganti sandi/sesi, pengamanan kanal internal dan pengelolaan kunci. Tuntaskan butir ASVS yang relevan. |
| Pemilik storage dan DBA | Pilih build/penyedia storage yang didukung dan berlisensi sesuai kebutuhan. Uji patch PostgreSQL dan operator pada salinan, termasuk role, collation, saldo dan restore. Verifikasi ulang setiap digest kandidat. |
| Operasi dan pemilik layanan | Sediakan runner, kapasitas disk/memori, batas storage, TLS/DNS, alert, penerima insiden, penyimpanan off-host dan escrow terpisah. Setujui target RPO/RTO berdasarkan drill pada ukuran data yang mewakili produksi. |
| Pemilik rilis | Minta CI hijau, scan image bersih sesuai gate, bukti deploy/update/rollback pada semua digest dan sign-off privasi/keamanan. Evaluasi kembali AC-12, AC-13, AC-15, AC-16, AC-17 dan AC-18 sebelum membuka akses data nyata. |
