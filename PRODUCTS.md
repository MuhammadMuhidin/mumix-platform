# Kontrak bisnis MUMIX Kos, Laundry dan Absen

Persetujuan pengguna: 16 Desember 2026, seluruh 40 rekomendasi. Kontrak ini mendefinisikan penerimaan implementasi, bukan pernyataan fitur sudah tersedia. Standar platform mengikuti [AGENTS](AGENTS.md) dan [kontrak existing](infra/deploy/CONSISTENCY.md). Identitas teknis produk existing tidak berubah.

## MUMIX Laundry

| ID | Keputusan disetujui |
| --- | --- |
| L1 | B — Kiloan dan satuan |
| L2 | A — Satu outlet per langganan |
| L3 | B — Pemilik dan staf |
| L4 | B — Diterima → Diproses → Siap diambil → Diambil |
| L5 | B — Bayar di awal atau sebelum pengambilan |
| L6 | A — Tautan privat tanpa login |
| L7 | A — Estimasi otomatis berdasarkan durasi layanan |
| L8 | A — Tanpa antar-jemput |
| L9 | A — Nota digital dan PDF |
| L10 | A — Catatan dan riwayat komplain |

Penerimaan: operator memilih layanan aktif, kuantitas kiloan atau satuan, pelanggan dan catatan; server menghitung rupiah dari tarif yang berlaku dan menyimpan snapshot; estimasi selesai dari layanan. Status hanya maju sesuai urutan, tidak boleh diambil sebelum lunas, tanpa piutang. Pencatatan penerimaan dana dipisahkan dari status pengerjaan; transaksi idempoten, bukti pembayaran bukan penerimaan dana. Status privat hanya untuk transaksi terkait, tidak ada daftar pelanggan publik. Nota dan laporan bersumber dari transaksi aktual. Komplain terkait transaksi, memiliki histori, bukan sistem kompensasi otomatis. Staf hanya akses operasional, pemilik mengelola konfigurasi dan laporan keuangan.

## MUMIX Kos

| ID | Keputusan disetujui |
| --- | --- |
| K1 | A — Satu bangunan per langganan |
| K2 | B — Beberapa penghuni per kamar, satu penanggung jawab |
| K3 | B — Bulanan dan tahunan |
| K4 | B — Tagihan otomatis sesuai periode sewa |
| K5 | B — Sewa, listrik, air dan biaya tambahan |
| K6 | B — Deposit opsional dan histori pengembalian |
| K7 | B — Pembayaran sebagian hingga lunas |
| K8 | A — Portal privat tagihan/pembayaran tanpa login |
| K9 | A — Catatan keluhan sederhana |
| K10 | A — Informasi publik kamar kosong |
| K11 | B — Pemilik dan staf |
| K12 | A — Fokus sewa, tanpa pembukuan pengeluaran |

Penerimaan: satu kamar tidak boleh memiliki dua kontrak sewa yang tumpang tindih; beberapa penghuni terkait satu kontrak dan satu penanggung jawab. Periode kalender mengikuti tanggal mulai, bukan 30/365 hari tetap. Penerbitan tagihan idempoten per kontrak/periode, termasuk setelah worker restart; tarif dan biaya tersimpan sebagai snapshot. Biaya tambahan dicatat secara eksplisit, bukan perkiraan meter otomatis. Pembayaran terverifikasi boleh parsial, tidak melebihi sisa tagihan; deposit merupakan kewajiban terpisah, pengembalian tercatat dan tidak dianggap pendapatan sewa. Penghentian sewa tidak menghapus histori atau kewajiban. Halaman publik hanya menampilkan informasi kamar kosong dan kontak usaha, bukan identitas penghuni atau booking. Portal privat terbatas pada kontrak terkait. Staf mengelola operasi sesuai izin; pemilik mengelola tarif, pengaturan dan laporan.

## MUMIX Absen

| ID | Keputusan disetujui |
| --- | --- |
| A1 | A — Satu lokasi per langganan |
| A2 | B — Akun masing-masing karyawan |
| A3 | C — QR dan validasi GPS |
| A4 | A — Tanpa selfie |
| A5 | B — Jam tetap dan shift |
| A6 | A — Masuk dan pulang |
| A7 | A — Keterlambatan otomatis |
| A8 | A — Pengajuan dan persetujuan izin, sakit, cuti |
| A9 | A — Koreksi dengan persetujuan dan audit |
| A10 | A — Pencatatan durasi lembur |
| A11 | A — Tanpa payroll |
| A12 | A — Web responsif tanpa perangkat khusus |

Penerimaan: pemilik mengatur lokasi dan jadwal kerja, karyawan login hanya mengakses dirinya. Server memverifikasi QR berumur pendek, identitas usaha, sesi, lokasi dan akurasi GPS pada saat aksi; waktu otoritatif server, tidak mempercayai jam browser. QR/GPS bukan jaminan antikecurangan; jangan mengklaim demikian. Tidak ada pelacakan lokasi kontinu, selfie atau biometrik. Satu kejadian masuk dan pulang per penugasan shift, termasuk lintas tengah malam; mutasi bersaing idempoten/terserialisasi. Keterlambatan, durasi dan lembur dihitung dari snapshot jadwal. Izin/sakit/cuti dan koreksi memerlukan persetujuan pemilik, histori sebelum/sesudah tetap ada. Lembur adalah durasi, bukan gaji.

## Standar bersama

| ID | Keputusan disetujui |
| --- | --- |
| S1 | A — Fitur paket sama, durasi berbeda |
| S2 | A — Pendaftaran oleh admin MUMIX |
| S3 | A — Aktivasi manual oleh admin |
| S4 | A — Setelah langganan berakhir histori terbaca, mutasi dibatasi |
| S5 | A — PDF dan Excel |
| S6 | A — Subdomain independen |

Domain target: `kos.mumix.biz.id`, `laundry.mumix.biz.id`, `absen.mumix.biz.id`. Tidak ada perubahan DNS dalam implementasi kode. Admin platform tidak mengakses rincian bisnis pelanggan. Pengelola dan staf/karyawan mengikuti role server dan isolasi tenant, bukan sekadar pembatasan UI. Gunakan autentikasi, sesi 12 jam, Argon2id, pemulihan email, langganan, komponen UI dan prosedur operasional existing; database dan credential terpisah. Terapkan RLS dengan role database terbatas, composite tenant FK, audit append-only, validasi server, rate limit dan transaksi bersaing. Unggahan bila tersedia wajib melalui scanner dan penyimpanan privat. Jangan menambah dependency atau layanan tanpa kebutuhan terverifikasi. Semua produk menjalani gate lint/typecheck/unit/build/integration PostgreSQL nyata/Playwright/security/cleanup; tidak boleh ada placeholder atau pengurangan testing. Fresh deploy mengikuti make config/deploy/verify. Landing hanya memuat tautan aktif ketika produk benar-benar tersedia. Full CI WSL dijalankan pengguna setelah implementasi lengkap.

Aturan teknis yang digunakan modul domain: Laundry memakai gram bulat untuk kiloan, jumlah barang bulat untuk satuan, pembulatan half-up per baris ke rupiah dan estimasi dari layanan terlama; Kos memakai tanggal kalender jangkar (akhir bulan disesuaikan tanpa menggeser periode berikutnya), batas akhir eksklusif, dan menolak penerbitan otomatis periode terakhir yang terpotong sampai nominalnya ditinjau (tidak ada prorata otomatis yang disepakati); Absen memakai QR HMAC berganti setiap 30 detik, GPS maksimal 30 detik menurut timestamp klien yang tidak menjadi bukti keaslian, radius 10–1000 meter, dan jarak ditambah ketidakpastian akurasi harus berada di dalam radius. Pembulatan keterlambatan ke atas, durasi kerja/lembur ke bawah per menit. Aturan ini diterapkan di domain, server dan migrasi produk; pengujian runtime serta penerimaan akhir belum terverifikasi; aturan teknis turunan lain harus dicatat, diuji, dan tidak memperluas scope bisnis. Tidak ada marketplace, payment gateway, payroll, POS generik, HRIS penuh, atau integrasi perangkat khusus.

## Matriks pemeriksaan penerimaan

| Keputusan | Bukti implementasi yang harus diuji |
| --- | --- |
| L1–L7, L9–L10 | Domain tarif/snapshot/status, service dan migrasi Laundry, status privat, PDF, komplain; fixture integrasi tenant dan lifecycle. |
| L8 | Tidak ada alur antar-jemput dalam cakupan produk. |
| K1–K11 | Domain periode, kontrak penghuni, penerbitan tagihan, biaya, pembayaran dan deposit, public/private projection, keluhan, role; fixture integrasi lifecycle. |
| K12 | Tidak ada pembukuan pengeluaran dalam cakupan produk. |
| A1–A3, A5–A10 | Lokasi, QR/GPS, shift, absensi dan pengajuan/keputusan/koreksi, audit dan RLS karyawan; fixture integrasi lifecycle. |
| A4, A11–A12 | Tidak ada selfie atau payroll; UI web harus diverifikasi responsif melalui E2E dan acceptance manual. |
| S1–S4 | Admin, paket, aktivasi, siklus akun, pembatasan langganan dan akses histori; uji lintas role/tenant dan expiry. |
| S5–S6 | PDF/XLSX, domain dan Compose independen; uji ekspor, readiness dan HTTPS setelah deployment terotorisasi. |

Matriks ini merupakan indeks review source, bukan hasil kelulusan 40/40. Tes yang ditambahkan masih harus dijalankan terhadap revisi rilis yang sama; jangan menyatakan acceptance selesai dari keberadaan file atau pemeriksaan statis saja.
