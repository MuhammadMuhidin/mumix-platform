# Phase 3 — pembayaran, verifikasi, dan integritas kas

## Audit awal dan referensi

Basis perubahan adalah `main` pada `1b6d24c`. Phase 1 memverifikasi sesi, mengunci akun sebelum tenant, dan memeriksa entitlement dengan waktu PostgreSQL. Phase 2 menyediakan tagihan materialized dengan nominal snapshot, transaksi Prisma, ledger append-only, dan audit transaksional. Sebelum perubahan, seluruh tagihan masuk perhitungan tunggakan dan reversal ledger hanya mengenal saldo awal atau transaksi langsung. Uji awal pada schema Phase 2 meluluskan 5 unit, 7 integrasi, dan 5 keamanan.

Inspeksi read-only mencakup service dan repository di `features/payment`, `features/deposit`, dan `features/paymentProof` pada commit Kas Amarta `97d14bc09e8a0ed10748dc01bfeccc751e98ec84`. Alur penerimaan kas, pemilihan periode depan, dan keputusan bendahara diimplementasikan ulang. Transaksi baru memakai tagihan materialized, member generik, dan satu commit PostgreSQL. Sumber, data, aset, dan konfigurasi Kas Amarta tidak disalin. [Pemetaan referensi](migration-reference.md)

## Matriks penerimaan

| Target | Invariant | Bukti executable |
| --- | --- | --- |
| AC-07 | Tunai/transfer, 1–50 tagihan lunas penuh dari satu anggota dan kas. Income memakai tanggal dana diterima. | `tests/integration/payments.test.ts` dan `tests/e2e/payments.spec.ts` memeriksa beberapa periode, dua tarif snapshot, jumlah eksak, tanggal ledger, dan perubahan tunggakan. |
| AC-08 | Kode opt-in per tagihan, penyimpanan privat, scan, pengiriman PENDING, keputusan pemilik kas. | `tests/integration/proofs.test.ts` mencakup retry unggahan terputus, penolakan berkas, uji antivirus EICAR, scanner mati, baca anonim/lintas kas, kode kedaluwarsa/dicabut, approval bersamaan, dan rejection. E2E memakai browser pengunjung terpisah. |
| AC-09 | Satu reversal penuh per pembayaran. Alokasi historis dan bukti tetap tersimpan. | `tests/integration/payments.test.ts` memeriksa race pembayaran dan reversal, bayar ulang setelah reversal, benturan payload, dan hasil rekonsiliasi. |
| SEC-03/04/06/08 | Isolasi tenant, entitlement, integritas saat gagal, dan privilege terbatas. | `tests/security/payment-races.test.ts` memakai koneksi runtime terpisah dan menunggu lock yang teramati. Failpoint PostgreSQL di suite integrasi menjatuhkan insert payment, insert ledger, audit perubahan invoice, dan audit approval. Assertion memeriksa payment, alokasi, status invoice/bukti, ledger, audit, serta record idempotensi. |

## Settlement dan rekonsiliasi

Mutasi memakai transaksi interaktif dengan isolasi READ COMMITTED. Lock akun dan tenant menserialkan mutasi kas dan perubahan hak akses. Setelah reservasi key melalui `INSERT … ON CONFLICT`, approval mengunci bukti PENDING dan settlement mengunci semua tagihan dengan `ORDER BY id FOR UPDATE`. Jumlah berasal dari snapshot dalam BIGINT. Composite FK alokasi mengikat tenant, anggota, tagihan, dan nominal. Pointer `invoices.paid_by` menunjuk satu alokasi efektif. Satu payment memiliki satu income dan maksimal satu reversal. Reversal melepaskan pointer dan mencatat entri lawan dengan tanggal serta alasan.

Constraint trigger deferred memverifikasi eligibility dan konsistensi posting sebelum commit. Kegagalan membatalkan reservasi key dan seluruh perubahan. Hasil key yang selesai immutable. Retry payload identik mengembalikan hasil semula, sedangkan fingerprint berbeda menghasilkan konflik. Urutan pilihan tagihan tidak memengaruhi fingerprint. Akun suspended kehilangan akses. Pelanggan expired tetap dapat membaca rekonsiliasi sesuai kebijakan baca privat.

`GET /api/customer/reconciliation` memakai satu snapshot statement PostgreSQL pada view `payment_integrity` dengan `security_invoker` dan RLS. Hasil memuat jumlah seluruh selisih serta maksimal 50 rincian. Bendahara dapat membandingkan nominal payment terhadap total dan snapshot alokasi, jumlah tagihan aktif, income pada tanggal dana diterima, serta reversal. Uji integrasi membaca posting timpang di dalam transaksi dan membuktikan PostgreSQL menolak commit-nya.

## Bukti privat

Bendahara menerbitkan kode setelah publikasi portal. Satu kode terikat satu tagihan, berlaku 24 jam, dan menerima satu digest berkas. Kode dibuat dengan HMAC terpisah secara domain pada UUID acak dan hanya digest kode disimpan di DB. Pengunjung memasukkan kode di formulir, dan browser mengirimkannya melalui header pada POST dengan origin/CSRF. Reissue, pencabutan, dan pelunasan menutup kode. Handler membatasi 30 percobaan per menit per alamat klien dan 6 per 10 menit per kode valid.

Karantina awal berada di buffer berukuran terbatas. Server memeriksa ukuran, tipe, signature, akhir berkas, ClamAV, dan dekode gambar maksimal 12 megapiksel sebelum menulis objek. Setelah lolos scan, metadata mereservasi key privat untuk satu gambar JPEG/PNG hingga 5 MiB. Conditional put dan finalisasi terpisah membuat retry berkas identik dapat memulihkan unggahan yang terinterupsi. Hanya bukti dengan `ready=true` masuk antrean. Eligibility diperiksa kembali pada finalisasi. Setiap objek yang ditulis memiliki reservasi DB. Reservasi yang belum selesai tetap tersembunyi untuk pemeriksaan operator apabila kode berakhir sebelum retry.

Saat unduh, server memeriksa sesi dan tenant, panjang dan digest, memindai ulang, serta mengirim JPEG tanpa metadata setelah memeriksa otorisasi lagi. Pengiriman publik menghasilkan audit dengan aktor anonim. Hanya CUSTOMER dapat memutuskan status. Settlement manual membiarkan bukti yang sebelumnya menunggu tetap PENDING untuk ditangani pemilik.

## Migrasi, pemulihan, dan verifikasi

Terapkan `202611270001_payments` dan jalankan kembali storage-init untuk memberi akses aplikasi hanya pada prefix bukti privat yang dibutuhkan. Jalankan `make migrate`, `make test`, `npm audit --audit-level=high`, dan `sh infra/secret-scan.sh` sesuai [README](../README.md). Sebelum upgrade sistem yang berisi data, ambil backup DB dan objek ke penyimpanan terenkripsi. Jika ada selisih, hentikan mutasi dan periksa rincian per payment. Aplikasi Phase 2 menghitung seluruh invoice sebagai tunggakan. Setelah posting Phase 3, pertahankan schema serta ledger dan lakukan perbaikan maju. Uji pemulihan pada salinan terisolasi sebelum membuka kembali akses.

Verifikasi lokal menggunakan Node 24.22.3, PostgreSQL 17.12, MinIO privat, Chromium, dan daemon ClamAV dari image Compose yang dipin. Driver Docker VFS memenuhi disk saat menyiapkan stack lengkap. PostgreSQL dan MinIO berjalan dalam container. Daemon, pustaka, sertifikat, dan signature dari image scanner yang sama dijalankan melalui loopback. Uji EICAR mencapai daemon tersebut.

- Enam migrasi lulus pada DB kosong, termasuk bootstrap/reset dan penerapan ulang. DB kedua dimigrasikan sampai Phase 2 dan diisi dengan suite keuangan pada revisi sebelumnya, kemudian menerima migration Phase 3. Regresi integrasi dan keamanan berjalan pada DB hasil upgrade.
- ESLint, TypeScript, build standalone, 5 unit, 13 integrasi, 8 keamanan, dan 4 E2E lulus. Suite mencakup regresi Phase 1–2. Form pembayaran diperiksa pada 390×844 dan verifikasi pada 1440×900.
- Endpoint live dan ready dari bundle standalone mengembalikan HTTP 200. Audit lockfile npm melaporkan 0 kerentanan. Gitleaks 8.30.1 memindai sumber terlacak tanpa temuan. Gate image dan hasil CI dilaporkan pada pull request. Restore drill off-host dan review keamanan independen merupakan gate produksi tersendiri.
