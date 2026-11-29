# Phase 4 — Transparansi, laporan, dan UI/UX

Basis perubahan adalah `main` pada `391596dcfbe8424f50c5754e0b94e0deaa2eb4fc`. Landing memakai paket tersedia dari database dan nomor WhatsApp dari konfigurasi. Dashboard ADMIN menampilkan akun, paket, langganan, dan kejadian platform. Dashboard CUSTOMER menyediakan navigasi kas, iuran, pembayaran, verifikasi, laporan, aktivitas, transparansi, dan pengaturan.

## Matriks penerimaan

| Target | Perilaku dan bukti |
| --- | --- |
| AC-10 | Portal dimulai dengan identitas kas. Bendahara dapat mempratinjau perubahan visibilitas sebelum menyimpan, memilih entri riwayat, mengunci slug pada publikasi, dan menyalin tautan. `tests/integration/reporting.test.ts` memeriksa DTO, izin tabel menurut role, isolasi lintas kas, dan expiry. `tests/e2e/phase-4.spec.ts` memeriksa visibilitas aktual, unggah dengan kode, serta penutupan portal dan unduhan setelah suspensi. `tests/integration/lifecycle.test.ts` mencakup draf, arsip, dan penguncian slug yang dipakai resolver. |
| AC-11 | Ringkasan dan laporan menggunakan `cash_report_totals`. Laporan privat mengambil agregat dan baris dalam satu snapshot statement PostgreSQL. PDF dan CSV menerima filter tanggal yang sama dengan halaman dan mengambil snapshot baru pada waktu unduh. Laporan publik dibentuk dari DTO publik. Pengujian mencakup nilai melewati presisi integer JavaScript, pembalikan lintas bulan, periode tanpa pembayaran, pembatasan ekspor ADMIN, serta pelolosan formula dan nominal panjang untuk Excel. |
| AC-14 | Navigasi, formulir, dialog, unggah, filter, unduhan, dan ukuran viewport diuji melalui Chromium yang menjalankan bundle produksi. Pemeriksaan mencakup navigasi keyboard, pemulihan fokus setelah Escape, target sentuh, status sibuk, dan tidak adanya overflow halaman. Axe memeriksa aturan WCAG 2.0–2.2 A/AA yang bisa diotomatisasi pada alur utama. |

## Proyeksi publik dan perhitungan

- Role database publik mengeksekusi proyeksi definer yang menerima slug. Proyeksi memakai resolver terbit yang lama, memasang konteks tenant yang dibatasi RLS, dan mengembalikan field eksplisit. Riwayat yang dipilih berisi tanggal, arah, jenis, dan nominal dari paling banyak 100 entri. Status iuran berupa agregat. Catatan, identitas anggota, berkas, token, ID tenant, dan audit tetap privat.
- Pengaturan unggah lama yang belum memiliki pilihan eksplisit tetap menghormati opt-in melalui kode per tagihan. Jika bendahara menonaktifkan unggahan, halaman dan validasi kode menolak pengiriman. Semua unggahan tetap terikat pada kode, kas, tagihan, masa aktif, dan pemeriksaan ClamAV.
- Saldo awal memakai seluruh entri sebelum periode. Saldo akhir menghitung saldo awal ditambah pemasukan dan dikurangi pengeluaran. Pembalikan masuk pada tanggal efektifnya. Laporan menaruh tagihan menurut jatuh tempo serta pembayaran dan pembalikannya menurut tanggal kas. Status tagihan dan tunggakan merefleksikan saat snapshot dibuat. Expiry mempertahankan laporan privat baca-saja sesuai aturan langganan.
- Laporan menerima rentang sampai 366 hari yang berakhir pada atau sebelum hari ini di zona waktu kas. Tabel di halaman menampilkan hingga 25 baris per bagian. Unduhan mencakup seluruh hasil privat hingga 5.000 baris per bagian. CSV memakai UTF-8 dengan BOM, pemisah koma, baris CRLF, dan teks untuk nominal di luar presisi Excel.

## Migrasi dan pemulihan

Terapkan `202611270002_reporting` dengan `make migrate`. Migrasi menambahkan pilihan visibilitas, tabel pilihan entri dengan FK komposit dan FORCE RLS, serta fungsi kalkulasi dan proyeksi. Riwayat ledger dan alokasi pembayaran tetap utuh. Database uji kosong menerima tujuh migrasi, lulus bootstrap/reset operator, dan melaporkan `No pending migrations` saat diulang. Database terpisah berisi saldo pembukaan dan portal sintetis Phase 3 mempertahankan nominal dan akses identitas setelah upgrade, dengan tambahan visibilitas tertutup secara default.

Untuk pemulihan, pertahankan schema dan data, hentikan mutasi selama investigasi, dan uji kompatibilitas image sebelumnya dengan salinan terisolasi sebelum menjalankannya kembali. Gunakan migrasi maju untuk memperbaiki schema. Jika perlu menutup akses publik selama pemulihan, pertahankan aturan status portal dan langganan.

## Verifikasi lokal

Lingkungan uji memakai Node 24.22.3, PostgreSQL 17, MinIO privat, ClamAV, dan Chromium 156.0.8078.79. Data seluruhnya sintetis. Kerangka pengujian memakai nomor konfigurasi sintetis untuk memeriksa tujuan CTA WhatsApp tanpa mengirim pesan.

| Pemeriksaan | Hasil |
| --- | --- |
| ESLint, TypeScript, build Next.js standalone | Lulus |
| Unit, integrasi PostgreSQL/MinIO/ClamAV, keamanan, E2E | 5 unit, 15 integrasi, 8 keamanan, dan 6 E2E lulus. Empat skenario browser melanjutkan regresi Phase 1–3. |
| PDF dan CSV | PDF publik dan privat dapat diunduh. Ekstraksi teks PDF mengonfirmasi saldo akhir Rp 200.000 di kedua mode dan catatan privat hanya pada laporan privat. CSV privat lolos pemeriksaan filter, BOM, dan awalan formula. |
| Smoke lokal | Liveness dan readiness HTTP 200 dari bundle standalone. |
| Dependensi dan rahasia | `npm audit --audit-level=high` melaporkan 0 kerentanan. Gitleaks 8.30.1 melaporkan 0 temuan. |
| Image dan operasi | Pemindaian image Trivy mengikuti workflow PR. Restore drill dan review keamanan independen merupakan gate rilis produksi. |

## Laporan visual

Playwright mengambil 56 tangkapan layar, masing-masing 28 untuk **390 × 844** dan **1440 × 900**. Cakupan meliputi landing, login, enam bagian ADMIN, seluruh bagian CUSTOMER, subhalaman kategori/tarif/tagihan, portal, laporan publik, unggah, dan portal yang ditutup. Tangkapan layar dialog dan proses simpan memakai area viewport. Halaman panjang memakai tangkapan layar halaman penuh.

Skenario menguji JavaScript, navigasi tab, formulir dengan respons tertunda, filter kosong, login gagal, pemilihan visibilitas, dialog konfirmasi, penguncian slug, penyalinan tautan, unggah gambar, dan unduhan. Semua tangkapan diperiksa terhadap overflow dokumen. Tabel laporan yang lebar dapat digulir di dalam area tabel. Skenario axe pada halaman dan dialog utama lulus pada kedua ukuran. Pemeriksaan ini mencakup bagian yang dapat diuji secara otomatis, ditambah penggunaan keyboard pada alur modal. Uji manual dengan pembaca layar belum dijalankan.

Ulangi pengujian pada database dan bucket uji yang terisolasi.

```sh
npm ci
npm exec -- playwright install --with-deps chromium
make migrate
npm run build
sh infra/local.sh test npm run test:e2e
```

Tambahkan `CHROMIUM_PATH` saat memakai Chromium sistem. Tangkapan berada di `test-results/phase-4-*/`. Workflow PR menyimpan PNG sebagai artefak `mumix-phase-4-visual`.

## Referensi implementasi

Proyeksi dan rekap dibangun pada kalkulasi ledger Phase 2, snapshot tagihan, dan penyelesaian pembayaran Phase 3. Konsep rekap per periode dan ekspor dipetakan ke `src/modules/report` sesuai dokumentasi seleksi. Phase 4 menggunakan dokumentasi repository ini sebagai referensi dan tidak mengambil kode, aset, atau data Kas Amarta.
