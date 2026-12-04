# Mumix Order
Aplikasi pemesanan QR meja, pembayaran di kasir dan laporan outlet. Kontrak bisnis: [docs/business-process.md](docs/business-process.md). Aturan engineering: [AGENTS.md](AGENTS.md).
## Implementasi saat ini
- Admin: paket tanpa harga/deskripsi bawaan, harga normal opsional, satu paket unggulan aktif, aktivasi pelanggan, perpanjangan, reset password, suspend outlet.
- Pemilik: katalog, foto privat MinIO, pilihan menu, QR meja, kasir, metode pembayaran, jadwal dan biaya.
- Pengunjung: katalog melalui QR, keranjang lokal, perhitungan ulang server, nomor harian dan status/struk bertoken.
- Kasir: input langsung, perubahan/pembatalan pending, polling, lock pembayaran, pembayaran final, cetak struk dan tiket dapur.
- Pemilik: pemulihan pembayaran terverifikasi, laporan analitis dan XLSX. Outlet expired hanya baca histori kecuali rekonsiliasi pembayaran yang sudah dimulai.
## Pengembangan
Dari apps/order, Node 24 dan Docker Compose v2:
```sh
make config
make dev
```
Buka http://localhost:3140. Project order-dev dan .local/stack.env terpisah dari produksi.
Bootstrap admin development memakai input tersembunyi dan skrip scripts/admin.mjs dalam service migrate; tests/e2e/run.sh melakukan bootstrap acak hanya pada stack disposable.
```sh
npm ci
make test
python3 infra/test-ops.py
npx playwright install --with-deps chromium
bash tests/e2e/run.sh
```
E2E membutuhkan stack development kosong. Jangan jalankan fixture terhadap database produksi. CI menjalankan lint, typecheck, unit, integrasi SQL, build, smoke dan scan.
## Release verification (tanpa GitHub Actions)
Gunakan checkout baru pada host pengujian yang menyediakan Node 24, Docker Compose, akses registry npm/Docker, Chromium dependencies dan Trivy download. Jangan gunakan VPS produksi atau stack order-dev existing.

```sh
cd apps/order
bash infra/verify-release.sh
```

Verifikasi menjalankan instalasi locked, lint, typecheck, unit, build, SQL dengan role migrator non-superuser, operator tests, stack disposable, E2E, dependency audit, Gitleaks/Semgrep/Trivy dan scan seluruh empat image (runtime, operator, PostgreSQL, MinIO). Gate gagal jika ada tahap gagal; tidak ada skip atau ignore vulnerability. Stack pengujian dibersihkan, .local tetap privat dan jangan digunakan kembali untuk verifikasi fresh. Screenshot/trace hanya data fixture, jangan unggah kredensial atau token. Hasil ini bukan pengganti uji VPS dan printer fisik.

## Operasi produksi
Dari root mumix-platform:
```sh
make config PRODUCT=order
```
Isi WHATSAPP_NUMBER dan pasangan FRONTEND_CPUS/FRONTEND_MEMORY, POSTGRES_CPUS/POSTGRES_MEMORY, MINIO_CPUS/MINIO_MEMORY di apps/order/.env (0600), kemudian ulangi config. Instalasi lama tetap membaca .state/order/stack.env jika .env belum ada; pindahkan file asli tanpa rotasi secret, bukan membuat file baru. Nama ORDER_APP/DB/STORAGE lama masih diterima. Terapkan limit tanpa build dengan `make resources PRODUCT=order`. Sesuaikan anggaran dengan kapasitas host yang masih tersedia. Jangan ubah secret setelah volume dibuat. Origin tetap https://order.mumix.biz.id, port loopback default 3140.
Setelah CI dan uji staging lulus, tersedia:
```sh
make deploy PRODUCT=order
make status PRODUCT=order
make verify PRODUCT=order
make update PRODUCT=order
make restart PRODUCT=order
make rollback PRODUCT=order
make admin PRODUCT=order
make logs PRODUCT=order
make images PRODUCT=order
```
Deploy bootstrap admin jika belum ada; tidak reset admin existing. NPM menggunakan external network proxy, upstream order-frontend:3000. Aktifkan HTTPS dan arahkan domain hanya setelah verifikasi internal. Gunakan VERIFY_PUBLIC=1 sesudah routing aktif. TRUST_PROXY_IP=yes hanya bila proxy menimpa X-Real-IP dan akses langsung dibatasi.
Operator memeriksa image dan checksum migrasi. Rollback hanya jika schema sebelumnya identik dan image tersimpan. Jika rollout gagal, jangan hapus volume; ulangi deploy/update pada revisi pending yang sama setelah penyebab diperbaiki. Khusus initial deploy tanpa release aktif yang sudah selesai migrasi tetapi frontend berhenti, recovery ke revisi perbaikan turunan dapat dilakukan dengan `ORDER_RESUME_PENDING=1 make deploy PRODUCT=order`. Operator menolak jika frontend berjalan, revisi bukan turunan pending, atau checksum database tidak identik dengan seluruh migrasi checkout baru. Secret, volume dan admin existing dipertahankan; pending diganti hanya setelah build berhasil. Jangan gunakan flag ini untuk update existing. Readiness mencatat tahap database control/tenant atau storage yang gagal ke log frontend tanpa mencetak detail credential. Jika migrasi gagal sebagian, lakukan investigasi dan recovery terkontrol sebelum mencoba ulang; jangan resolve migration tanpa memeriksa database.
## Batas teknis dan gate rilis
Kesiapan produksi memerlukan bukti CI dan uji VPS/Chromium pada revisi yang digunakan. Backup/restore PostgreSQL dan MinIO, scanner/image audit, uji printer fisik, uji beban, pengujian akses lintas tenant dan rekonsiliasi perlu diverifikasi. Foto hanya JPEG/PNG/WebP yang di-decode lalu di-encode ulang; MinIO privat. Katalog dibatasi 500 menu sebagai batas teknis; antrean, riwayat, pelanggan dan histori langganan dipaginasi 50 data. Ekspor dibatasi 5000 transaksi per file; pecah rentang bila lebih. Penghapusan katalog yang belum pernah dipakai bersifat permanen; item yang pernah dipakai diarsipkan. Kategori yang masih memiliki menu aktif harus dikosongkan terlebih dahulu; akun kasir dinonaktifkan untuk mempertahankan audit identitas. Durasi paket satuan hari, pembulatan setengah ke atas. Lock 2 menit; marker penerimaan dana tidak otomatis hilang setelah lease habis. Pemilik dapat mencatat penerimaan yang telah diverifikasi atau melepas marker jika dana terbukti belum diterima. Jangan menerima uang dua kali. Tidak ada refund/diskon/inventaris/shift/delivery.

Untuk builder di belakang proxy TLS, set `BUILD_CA` ke path absolut berkas CA tepercaya. Compose meneruskannya sebagai secret BuildKit saat membangun frontend dan operator.

Harga paket: harga jual wajib, harga normal opsional harus lebih tinggi dan benar-benar merupakan harga pembanding yang berlaku. Kosongkan harga normal untuk menyembunyikan harga coret/penghematan. Pilih maksimal satu paket aktif sebagai unggulan; nonaktifkan unggulan sebelumnya sebelum memilih yang baru. Estimasi bulanan tampil untuk durasi di atas 30 hari (365 hari dibagi 12; durasi lain berdasarkan 30 hari), bukan cicilan. Harga jual saja dicatat dalam langganan. Tidak ada paket, harga atau deskripsi yang dibuat otomatis.

### Reset password admin produksi

Setelah rilis yang mendukung reset terpasang, jalankan dari root monorepo `make reset-password PRODUCT=order` pada terminal privat. Masukkan email/username admin aktif, password baru, dan ulangi password. Password dikirim melalui stdin, bukan argumen; sesi lama dicabut. Target ini tidak membuat akun, mengaktifkan akun nonaktif, atau mereset akun pelanggan. `make admin` tetap hanya bootstrap. Jika checkout belum cocok dengan rilis, jalankan update produk terlebih dahulu.

## Kontrak bisnis
Produk pemesanan melalui QR meja dengan pembayaran langsung ke kasir. Satu outlet per pelanggan; pesanan masing-masing pengunjung independen. Ketentuan disetujui pemilik:
1. Satu outlet, satu akun pemilik, satu langganan; tidak ada multi-cabang.
2. Akun kasir individual dibuat/reset/dinonaktifkan pemilik; pemilik boleh menjadi kasir; audit identitas transaksi.
3. Kategori dinamis, menu dengan foto/deskripsi opsional, variasi dan tambahan opsional, catatan.
4. Pengunjung hanya mengubah keranjang; pemilik/kasir mengubah order pending dengan audit dan tanpa harga manual.
5. Metode pembayaran dinamis tunai/nontunai; tunai default dapat nonaktif; satu metode per transaksi, verifikasi manual, kembalian tunai otomatis.
6. Pajak dan biaya layanan opsional default mati; total final terlihat sebelum order, rincian pada struk, snapshot konfigurasi. Dasar pajak/rule pembulatan harus ditentukan eksplisit; tarif mengikuti kebijakan outlet dan aturan setempat.
7. QR permanen per meja, nama bebas, aktif/nonaktif, unduh/cetak, rotasi token; tanpa sesi meja.
8. Kasir/pemilik boleh buat order meja atau takeaway; jalur QR dan CASHIER memakai kalkulasi yang sama.
9. Lunas final; kasir wajib konfirmasi rincian/ketersediaan sebelum menerima uang; tidak ada refund; pengembalian luar sistem tidak mengoreksi laporan.
10. Pending kedaluwarsa otomatis, default 30 menit dapat diatur; batal/expired tidak dapat dibayar kembali; simpan histori.
11. Jadwal mingguan, lintas tengah malam dan 24 jam, penutupan sementara pemilik/kasir; hanya pemilik mengatur jadwal; menu QR masih bisa dilihat ketika tutup, order lama tetap dapat dibayar selama valid.
12. Ketersediaan menu/variasi/tambahan manual oleh kasir/pemilik; menu habis tetap terlihat; hanya pemilik kelola harga/menu/arsip; validasi saat order dan sebelum pembayaran; tanpa inventaris.
13. Semua fitur untuk semua paket; admin menentukan harga jual, durasi, deskripsi tanpa fallback, harga normal opsional yang lebih besar dari harga jual, serta maksimal satu paket unggulan aktif. Harga coret, penghematan dan estimasi bulanan hanya presentasi langganan; aktivasi/perpanjangan tetap memakai snapshot harga jual. Pembayaran langganan manual; batas teknis keamanan.
14. Expired: pemilik akses histori dan ekspor/cetak ulang read-only; kasir dan operasional serta katalog berhenti; pending ditutup, tidak hidup lagi setelah renewal; pengingat H-7/3/1; QR tetap berlaku; pesan publik netral.
15. Struk dan tiket dapur opsional setelah lunas; tiket tanpa harga; tanpa akun/status dapur.
16. Laporan transaksi PAID, subtotal/pajak/layanan/total terpisah; periode, kasir, metode; tren, menu terlaris, jam teramai; Excel; kasir hanya histori sendiri; tanpa akuntansi.
17. UI seragam MUMIX; nama, alamat, kontak outlet; tanpa logo/tema/warna custom.
18. Nomor urut harian per outlet dengan zona waktu lokal; dari 001, tidak didaur ulang, ID permanen terpisah; atomik PostgreSQL.
19. Cetak via browser thermal 58/80mm, ukuran default configurable; struk digital, cetak ulang tidak menciptakan transaksi; gagal cetak tidak membatalkan pembayaran.
20. Tanpa diskon, voucher, promosi, loyalitas.
21. Tanpa shift kasir dan rekonsiliasi laci.
22. Nama panggilan opsional; tanpa login/email/WA pengunjung; token status/struk aman, bukan nomor antrean.
23. Polling 5 detik; notifikasi visual dan suara opsional setelah interaksi browser; cari nomor/meja/nama; antrean bersama, histori per kasir.
24. Data katalog yang belum digunakan dapat dihapus; yang pernah dipakai diarsipkan; histori snapshot tidak berubah.
25. Admin MUMIX hanya akun, paket, langganan; tidak akses menu, rincian maupun nominal penjualan.
26. Slug dibuat admin, permanen, unik, reserved names, tidak dialokasikan ulang; keamanan berdasarkan tenant ID.
27. Katalog hanya melalui QR meja yang valid; tidak ada katalog publik terpisah, delivery atau order dari rumah.
28. Keranjang localStorage per outlet/meja, kedaluwarsa 24 jam; validasi server; kosongkan setelah sukses; arahkan langsung ke halaman status/struk bertoken tanpa menyimpan tautan pesanan terakhir atau menampilkannya di katalog QR.
29. Akun dan langganan dibuat atomik setelah pembayaran langganan; password sementara, wajib diganti saat pertama login; renewal aktif menambah dari akhir sebelumnya, expired dari aktivasi baru; histori permanen; tanpa trial.
30. Lock pembayaran sementara atomik, hanya pemegang lock dapat konfirmasi; pelepasan hanya sebelum uang diterima, lease terbatas dan pemeriksaan ketika ditinggalkan; idempotent; jangan menerima pembayaran lagi tanpa rekonsiliasi jika koneksi putus.

### Siklus kata sandi akun

- Akun pelanggan/pemilik baru dan akun yang direset menggunakan kata sandi sementara yang berlaku 24 jam. Server membuatnya dengan CSPRNG 32 byte (64 karakter hex), hanya mengirim hasil penerbitan setelah transaksi berhasil, dan menyimpan hash Argon2id. Formulir provisioning tidak menerima kata sandi pilihan operator. Admin platform yang dikelola melalui CLI tetap menggunakan jalur bootstrap/reset operator yang terpisah. Aturan juga berlaku untuk kasir.
- Login pertama setelah pembuatan/reset membatasi sesi sampai kata sandi pribadi dibuat. Tidak perlu memasukkan ulang kata sandi sementara. Kata sandi baru harus 15–128 karakter, berbeda dari sebelumnya, dan dikonfirmasi.
- Perubahan mandiri pada akun aktif membutuhkan kata sandi saat ini dan konfirmasi kata sandi baru. Menu Ganti kata sandi tersedia dari akun. Reset/perubahan mencabut sesi lama dan dicatat dalam audit; kredensial tidak dicatat dalam log.
- Akun aktif lama tidak dipaksa mengganti kata sandi melalui migrasi. Kata sandi disimpan sebagai hash, bukan plaintext. Autentikasi dan data tiap produk tetap independen.
- Akun yang masih menunggu penggantian kata sandi pada saat migrasi mendapat tenggat 24 jam dari migrasi.
