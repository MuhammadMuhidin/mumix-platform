# Phase 2 — kas, anggota dan iuran

Basis implementasi adalah `main` pada `f5ce6e2642541030f8b079c8d1640bf2e1018614`. Sebelum migrasi keuangan, empat migration baseline diterapkan pada PostgreSQL 17.12 dan suite Phase 1 dijalankan dengan role aplikasi. Empat unit, tiga integrasi, empat security dan dua E2E lulus. Alurnya mencakup autentikasi, aktivasi, rotasi dan pencabutan sesi, expiry saat menunggu lock, isolasi objek dan RLS, MinIO privat serta publikasi portal.

## Modul dan matriks penerimaan

| Target | Perilaku yang dapat diperiksa | Bukti executable |
| --- | --- | --- |
| AC-05 | Satu saldo awal per kas. Entri langsung mewarisi arah kategori. Saldo adalah jumlah bertanda sampai tanggal efektif. Reversal membawa nominal lawan penuh, tanggal, aktor, alasan dan tautan ke asal. | `tests/unit/finance.test.ts`, `tests/integration/finance.test.ts`, `tests/e2e/finance.spec.ts` |
| AC-06 | Kode anggota unik per tenant, periode keanggotaan tersimpan, iuran bulanan/sekali bayar, histori tarif, tagihan dengan snapshot dan rekap 12 bulan. | Uji integrasi mencakup Februari kabisat, tanggal nonaktif, reaktivasi, tarif yang disisipkan setelah tagihan terbit, tagihan ulang dan halaman kedua hasil filter. E2E membuat dua bulan tanpa pembayaran. |
| AC-07, fondasi | Identitas tagihan stabil, FK tarif/nominal, keunikan anggota–iuran–periode dan tanggal jatuh tempo tersimpan. Seluruh tagihan fase ini berstatus belum lunas. | Integrasi memeriksa saldo kas tetap nol setelah generation dan jumlah tunggakan sesuai tagihan. |
| AC-12 | Trigger mencatat setiap perubahan anggota, masa keanggotaan, kategori, iuran, tarif, tagihan, ledger dan metadata bukti. Aktor, resource, request ID dan perubahan tersimpan dalam transaksi yang sama. | Uji kegagalan audit membatalkan posting. Uji SQL role runtime menolak UPDATE/DELETE ledger, DELETE audit dan FK lintas tenant. Suite lifecycle memeriksa audit control plane. |

Navigasi privat berawal di `/dashboard`. Daftar anggota, transaksi, kategori, jenis iuran, tarif, tagihan dan aktivitas memakai query terparameterisasi dengan filter tenant, pencarian, urutan stabil serta LIMIT/OFFSET di PostgreSQL. Jumlah hasil yang dibaca paling banyak ukuran halaman ditambah satu untuk menentukan tautan berikutnya.

## Aturan yang diterapkan

- Nilai per transaksi menerima string desimal positif sampai 9223372036854775807 rupiah. PostgreSQL menyimpan BIGINT dan menjumlahkannya dalam NUMERIC. API mengembalikan nominal sebagai string. Saldo dapat negatif. Dashboard menampilkan peringatan defisit.
- Tanggal efektif dan tanggal jatuh tempo memakai DATE. Ringkasan menghitung saldo sampai hari ini di zona profil, dengan default Asia/Jakarta. Pemasukan dan pengeluaran bulan berjalan mencakup entri opening dan reversal sesuai arah masing-masing. Transaksi bertanggal mendatang tercantum dalam ledger dan masuk saldo saat tanggalnya tercapai.
- Pembalikan dapat efektif pada atau setelah tanggal asal. Sesudah pembalikan saldo awal, bendahara mencatat transaksi pengganti melalui kategori. Satu opening tetap menjadi batas sepanjang riwayat kas.
- Jatuh tempo pertama menentukan hari jadwal. Bulan yang lebih pendek menggunakan hari terakhir bulan. Keanggotaan berlaku mulai tanggal bergabung, sampai sebelum tanggal pertama nonaktif. Syarat keanggotaan dan tarif keduanya diperiksa pada tanggal jatuh tempo. Pengaktifan kembali menambah interval baru. Tagihan yang sudah terbit mempertahankan nominalnya.
- Bendahara memicu generation secara eksplisit untuk satu hingga 12 bulan per permintaan. Repeated generation dengan key baru menambahkan tagihan yang masih kurang. Retry key dan payload yang sama mengembalikan hasil semula. Tunggakan dimulai sehari setelah jatuh tempo. Rekap tahunan menampilkan dua belas bulan, termasuk bulan bernilai nol.
- Setiap mutasi memakai identity, lock tenant dan entitlement Phase 1. Fingerprint dan hasil per tenant, operasi dan key disimpan atomik bersama perubahan bisnis. Constraint unik melindungi saldo awal, reversal dan tagihan lintas key. Trigger audit membutuhkan aktor serta request ID. Nama anggota, kode pribadi, catatan bebas dan digest berkas dikeluarkan dari payload audit. Aktivitas privat dapat ditelusuri melalui ID resource.
- Satu bukti JPEG/PNG per entri, maksimum 5 MiB dan 12 megapiksel. Server memeriksa ukuran, MIME, signature dan akhir berkas, memindai dengan ClamAV, lalu mendekode gambar. Setelah reservasi metadata, server menulis objek privat pada key tenant/UUID dengan conditional put. Retry berkas identik menyelesaikan reservasi yang tertunda jika proses berhenti setelah penulisan objek. Metadata siap baru terlihat setelah finalisasi. Saat unduh, layanan memeriksa sesi, objek, digest dan hasil scan, lalu mengirim salinan JPEG tanpa metadata. ClamAV yang tidak tersedia menghasilkan HTTP 503. Operator harus menjaga pembaruan signature dan kapasitas pemindai. Bukti hanya melampiri entri yang sudah tercatat. Alokasi pembayaran dan approval bukti tetap menjadi pekerjaan Phase 3.

## Selective migration

Inspeksi read-only dilakukan pada commit Kas Amarta `97d14bc09e8a0ed10748dc01bfeccc751e98ec84`. Modul diimplementasikan kembali di Mumix Cash. Pada root tree yang diperiksa tidak ditemukan berkas lisensi. PR tidak menyalin kode, fixture, aset atau konfigurasi sumber.

| Referensi | Konsep | Implementasi baru |
| --- | --- | --- |
| `features/cashflow/cashflowService.js`, `cashflowRepository.js` | Income, expense, kategori arah dan bukti | `finance/ledger.ts`, `receipts.ts`, summary SQL, AC-05 |
| `features/personal/personalService.js` | Tanggal bergabung, pencarian dan status aktif | `finance/members.ts`, interval yang mempertahankan histori, AC-06 |
| `lib/public/publicCalculations.js`, `lib/reportSummary.js` | Tunggakan dan rekap kas | `finance/billing.ts`, `queries.ts`, kalender dan snapshot privat, AC-05/06 |
| `features/activity/activityService.js` | Daftar aktivitas dan filter | Trigger audit transaksional dan daftar aktivitas tenant, AC-12 |

## Migrasi, operasi dan reproduksi

Migration `202611260005_finance` menambahkan sembilan tabel dengan FORCE RLS. Referensi antarobjek memuat tenant ID. Audit portal lama mempertahankan FK profil, sedangkan audit keuangan menggunakan resource ID. Constraint mengharuskan tepat satu referensi terisi. Role control dan public tidak menerima grant tabel keuangan. Capability baca/tulis objek dibatasi pada prefix receipts, sedangkan prefix karantina Phase 1 tetap hanya menerima PutObject.

Jalankan `npm ci`, `make migrate` lalu gate di README pada DB/bucket uji terisolasi. Jalankan pemindai dan terapkan ulang storage-init saat memperbarui stack. Sebelum perubahan pada sistem berisi data, siapkan snapshot DB serta salinan terenkripsi objek. Jika aplikasi perlu dikembalikan, hentikan mutasi terlebih dahulu, pertahankan schema dan data tambahan, lalu uji kompatibilitas image sebelumnya pada salinan. Gunakan migration perbaikan maju. Menghapus tabel ledger, audit atau objek bukti akan menghilangkan histori.

Untuk rekonsiliasi dengan role runtime, jalankan dalam transaksi yang sudah memiliki context tenant pelanggan, menggunakan parameter tanggal bisnis yang sama seperti dashboard.

```sql
SELECT COALESCE(SUM(CASE direction WHEN 'INCOME' THEN amount ELSE -amount END), 0) AS saldo
FROM ledger_entries
WHERE tenant_id = current_tenant() AND effective_on <= $1::date;

SELECT COUNT(*) AS jumlah, COALESCE(SUM(amount), 0) AS tunggakan
FROM invoices
WHERE tenant_id = current_tenant() AND due_on < $1::date;
```

## Verifikasi lokal

Node 24.22.3, npm 11.19.1, PostgreSQL 17.12, MinIO dan Chromium 156. Pemindai lokal memakai daemon, pustaka, sertifikat dan signature dari digest OCI yang sama dengan Compose. Docker dengan storage driver VFS kehabisan ruang saat pemindai dan stack penuh dijalankan bersama. Pengujian akhir memakai clamd melalui TCP loopback dan PostgreSQL/MinIO dalam container. Saat percobaan awal, berkas inisialisasi PostgreSQL dari checkout lokal mode 0700 tidak dapat dibaca proses postgres. Izin baca skrip lokal dipulihkan sebelum menjalankan migrasi dan regresi.

Suite baru dan baseline berjalan lewat perintah di README. Migrasi diuji sebagai upgrade dari Phase 1 yang berisi data sintetis dan pada database kosong terpisah. Penerapan ulang melaporkan `No pending migrations`. Build standalone dan smoke aplikasi bersifat lokal. Build/scan image frontend, restore drill, pengujian kapasitas dan peninjauan keamanan independen merupakan gate terpisah sebelum produksi.

| Pemeriksaan | Hasil lokal |
| --- | --- |
| ESLint, TypeScript, build Next.js standalone | Lulus |
| Unit, integrasi, security, E2E Chromium | 5 + 7 + 5 + 3 kasus lulus, tanpa skip |
| Bootstrap pada DB kosong | Bootstrap pertama, penolakan duplikat, reset dan dua event audit lulus |
| Liveness dan readiness | Kedua endpoint mengembalikan HTTP 200 dengan status `ok` |
| Dependency dan secret scan | `npm audit --audit-level=high` melaporkan 0 vulnerability. Gitleaks 8.30.1 memindai sumber terlacak tanpa temuan. |
| Tampilan ringkasan | Diperiksa pada screenshot Chromium 390×844 dan 1440×900 |

Saat regresi diulang pada database uji yang telah berisi lebih dari satu halaman pelanggan, E2E Phase 1 menunggu akun yang berada di halaman lain. Test kini mengikuti navigasi paginasi paket dan pelanggan setelah submit, lalu menjalankan kembali seluruh assertion aktivasi, publikasi, reset dan suspensi. Tiga skenario Chromium lulus pada database yang sama.
