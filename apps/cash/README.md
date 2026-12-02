# MUMIX CASH

**Kesiapan produksi:** tidak ada verifikasi baru yang membuktikan seluruh gate pada revisi ini lulus. Audit 28 November 2026 menyatakan NO-GO; lihat [bukti audit pada revisi terdokumentasi](https://github.com/MuhammadMuhidin/mumix-platform/blob/9d1aaa603ebd12165e6b038c41374710428f7012/apps/cash/docs/production-readiness-report.md). Hasil historis tidak otomatis berlaku untuk kode sekarang. Verifikasi ulang AC-01–AC-20, scan image, pemulihan dan persetujuan pemilik sebelum menyatakan siap produksi.

Aplikasi kas bersama untuk bendahara. Dashboard pelanggan mencakup saldo kas, ledger, anggota, kategori, jenis iuran, riwayat tarif, tagihan, tunggakan dan aktivitas. Portal `/member/[slug]` menampilkan data kas yang dipilih bendahara. Laporan privat dan publik mendukung pemilihan periode serta unduhan PDF dan CSV. Spesifikasi produk dan batas peran ada di [AGENTS.md](AGENTS.md).

## Menjalankan dari checkout baru

Gunakan Linux atau macOS, Node.js 24, npm, Make, Docker dan Docker Compose v2. Jalankan dari `apps/cash` (root produk), bukan root monorepo.

```sh
npm ci
make migrate
make dev
```

Buka http://localhost:3000. Pertahankan hostname `localhost` sepanjang sesi. Browser memperlakukan loopback sebagai secure context untuk cookie Secure. Setiap origin di luar loopback memerlukan HTTPS. `make migrate` membuat konfigurasi development acak di `.local/stack.env` (0600), menjalankan PostgreSQL, MinIO dan ClamAV, menyiapkan policy bucket, lalu menerapkan migration versioned. Jangan menghapus atau meregenerasi berkas ini selama volume masih digunakan. Tidak ada akun atau paket bawaan.

### Bootstrap dan pemulihan admin

Gunakan terminal privat di host operator. Perintah berikut memakai Bash, meminta kata sandi minimal 15 karakter melalui input tersembunyi dan mengirimnya melalui stdin. Email dibaca saat runtime.

```bash
read -r -p 'Email admin: ' admin_email
read -rs -p 'Kata sandi: ' admin_password; printf '\n'
printf '%s' "$admin_password" | sh infra/local.sh operator npm run admin -- bootstrap "$admin_email"
unset admin_password
```

Bootstrap dikunci di database dan menolak admin kedua. Untuk memulihkan kredensial admin, jalankan `make reset-password PRODUCT=cash` dari root monorepo untuk produksi, atau ulangi input kata sandi tersembunyi di atas dengan mengganti `bootstrap` menjadi `reset-password` untuk lokal. Reset mencabut semua sesi dan membatalkan kode lama. Hindari merekam kata sandi atau meneruskannya ke log.

### Alur pertama

1. Masuk di `/login`. Di **Paket Langganan** pada `/admin`, buat paket dengan durasi dan harga yang ditetapkan operator.
2. Buat pelanggan. Aplikasi membuat akun dan satu tenant dalam transaksi yang sama. Kirim kata sandi sementara (berlaku 24 jam) melalui kanal privat yang telah diverifikasi.
3. Buka tab **Langganan**, pilih pelanggan dan paket, dan aktifkan setelah pembayaran langganan diverifikasi.
4. Pelanggan masuk di `/login` menggunakan email dan kata sandi sementara, lalu wajib membuat kata sandi baru tanpa memasukkan ulang kata sandi sementara. Di **Transparansi**, simpan nama dan slug, periksa pratinjau, lalu konfirmasi publikasi.
5. Uji `/member/[slug]` dari sesi anonim. Arsip, suspensi, pencabutan, atau akhir masa aktif segera menutup portal.

### Mencatat kas dan menagih iuran

1. Masuk sebagai bendahara dengan langganan aktif. Pada **Cashflow → Transaksi kas**, catat saldo awal jika diperlukan. Pada **Kategori**, buat kategori pemasukan atau pengeluaran lalu buka kategori tersebut untuk mencatat transaksi.
2. Buka entri di **Transaksi kas** untuk melampirkan satu gambar JPEG/PNG atau melakukan reversal penuh dengan tanggal dan alasan. Simpan transaksi pengganti bila diperlukan. Saldo pada **Ringkasan** mengikuti tanggal efektif di zona waktu kas.
3. Tambah anggota dengan kode unik dan tanggal bergabung. Isi tanggal pertama nonaktif untuk mengakhiri keanggotaan. Sistem membatalkan tagihan belum lunas yang jatuh tempo di luar masa keanggotaan. Aktivasi kembali membuka masa keanggotaan baru.
4. Pada **Jenis iuran**, tentukan jadwal, jatuh tempo pertama dan nominal. **Tambah tarif** menyimpan tarif dengan tanggal berlaku tersendiri. Pilih **Buat tagihan periode** untuk satu bulan atau rentang hingga 12 bulan.
5. Pada **Tagihan dan tunggakan**, **Batalkan tagihan** mempertahankan snapshot, mengeluarkan nominal dari total iuran dan tunggakan, serta menutup akses pengiriman bukti untuk tagihan tersebut. Untuk tagihan lunas, balikkan pembayaran terlebih dahulu. Gunakan **Terbitkan ulang tagihan** pada tagihan batal yang memenuhi masa keanggotaan, lalu konfirmasi tarif yang berlaku pada tanggal jatuh tempo. Rekap tahunan mencakup seluruh kas untuk tahun pada filter bulan, atau tahun berjalan jika filter kosong.

### Menerima dan memverifikasi pembayaran

1. Di **Tagihan dan tunggakan**, cari nama atau kode anggota. Buka **Catat pembayaran**, pilih satu atau beberapa tagihan anggota tersebut, metode tunai atau transfer, dan tanggal dana diterima. Untuk periode mendatang, buat tagihannya terlebih dahulu. Konfirmasi rincian dan jumlah rupiah yang ditampilkan.
2. Publikasikan portal, aktifkan **Pengiriman bukti pembayaran mandiri** pada Transparansi. Anggota menggunakan kode anggota yang sudah dimiliki, memilih satu atau beberapa tagihan (maksimal 50) dan mengunggah satu JPEG/PNG hingga 5 MiB setelah kompresi. Jika publikasi daftar anggota juga disetujui, anggota dapat memilih nama dari halaman status tagihan. Portal yang sebelumnya hanya mengizinkan kode unggah harus mengaktifkan pengiriman mandiri secara eksplisit; bukti lama tetap dapat diverifikasi.
3. Anggota membuka `/member/[slug]/bukti` atau memilih tagihan dari portal dan mengirim gambar. Di **Verifikasi bukti**, bendahara mengunduh salinan aman dan memeriksa dana yang masuk. **Setujui bukti** mencatat transfer pada tanggal penerimaan. **Tolak bukti** menyimpan alasan. Bukti yang berbenturan dengan pembayaran manual tetap menunggu keputusan bendahara.
4. Tagihan mendatang dapat dipesan melalui **Booking pembayaran**; status booking mengikuti tagihan, dan pembatalan tidak mengubah saldo. Gunakan daftar Booking untuk pelunasan setelah dana diterima. Di **Pembayaran**, **Balikkan pembayaran** mencatat pengeluaran lawan dan membuka kembali tagihan yang memenuhi masa keanggotaan saat jatuh tempo. Histori alokasi dan keputusan bukti tetap tersedia. **Rekonsiliasi** menampilkan jumlah pembayaran yang berselisih dan menyediakan rincian bagi pemilik kas.

Untuk mencatat dana dari beberapa anggota sekaligus, gunakan **Catat pembayaran massal** pada daftar tagihan yang difilter. Pilih maksimal 50 tagihan pada halaman aktif, metode dan tanggal penerimaan yang sama. Sistem membentuk pembayaran terpisah per anggota dalam satu transaksi atomik; seluruh batch batal jika ada tagihan tidak sah.

### Menerbitkan data kas dan mengunduh laporan

Visibilitas nama, status tagihan, tunggakan dan kuitansi individual merupakan opt-in terpisah, default mati. Bendahara wajib memastikan izin publikasi. `/member/[slug]/anggota` menyediakan filter periode, pencarian, status dan kuitansi PDF untuk tagihan yang masih lunas. Keterangan publik transaksi diisi terpisah dari catatan privat; daftar maksimal 100 transaksi terbaru yang dibagikan dapat dicari. Pengingat iuran dapat dibagikan melalui WhatsApp dari Pengaturan; tidak ada pengiriman otomatis.

1. Di **Cashflow**, pilih transaksi yang akan tampil dalam riwayat publik. Portal mengambil jenis, tanggal dan nominal untuk transaksi yang dipilih.
2. Di **Transparansi**, atur data yang diizinkan dan buka **Pratinjau pengunjung** untuk melihat perubahan sebelum menyimpannya. Jika pengaturan berubah di tab lain, muat ulang pengaturan dan terapkan kembali pilihan. Saat portal pertama kali dipublikasikan, slug dikunci. Gunakan **Salin tautan** untuk membagikan alamatnya.
3. Di **Laporan**, pilih bulan atau rentang tanggal hingga 366 hari sampai hari ini. Unduhan PDF dan CSV memakai filter yang sama. Bila suatu bagian melampaui 5.000 baris, perkecil rentang.
4. Jika opsi **Laporan publik** aktif, pengunjung dapat membuka laporan yang mengikuti visibilitas portal. CSV berformat UTF-8 dengan BOM dan pemisah koma. Di Excel, gunakan impor teks/CSV dan pilih pemisah koma jika perlu.

## Konfigurasi dan batas kepercayaan

| Proses | Konfigurasi |
| --- | --- |
| Aplikasi | `APP_ORIGIN`, tiga URL koneksi runtime yang dibentuk Compose dari konfigurasi operator, `RATE_KEY` acak 32 byte hex, endpoint/bucket/kredensial storage terbatas |
| Operator | `MIGRATION_DATABASE_URL` khusus `cash_migrator` untuk migrasi dan bootstrap/reset |
| PostgreSQL baru | `infra/init-db.sh` membuat role, menetapkan pemilik schema, mencabut CREATE/TEMP publik dan memisahkan privilege |
| MinIO | `infra/storage-init.sh` membuat bucket privat dan identitas aplikasi terbatas pada objek receipt dan bukti pembayaran privat |
| Pemindai | `CLAMD_HOST` dan `CLAMD_PORT` menunjuk layanan ClamAV privat. Compose mengisi host `scanner`. Override development memakai loopback 53310. Pemindai harus siap saat mengunggah atau mengunduh bukti. |
| Opsional | `WHATSAPP_NUMBER` dalam format internasional tanpa tanda tambah. `TRUST_PROXY_IP=yes` hanya di belakang ingress tunggal yang **menimpa** X-Real-IP dan mencegah akses langsung ke app |

Generator development menghasilkan password hex yang aman di URL. Untuk secret eksternal, percent-encode komponen password di connection string. Jalankan proses aplikasi hanya dengan env runtime. Compose memberikan password migrator hanya ke inisialisasi DB. Aplikasi yang dijalankan lewat `make dev` membaca env runtime melalui wrapper. Jangan source seluruh env operator ke shell yang menjalankan Next.

`docker-compose.yml` memakai project `cash`, named volumes dan network privat. Frontend modular monolith mendengarkan port 3000. File override development mengekspos PostgreSQL (55432) dan MinIO (59000) hanya ke loopback untuk CLI/test lokal. Override development memakai project `cash-dev`; produksi memakai `cash`, named volumes privat dan frontend non-root pada network proxy eksternal. Drill dan restore memakai project unik. Nama container mengikuti `<project>-<service>`. Peralihan dari project produksi lama merupakan instalasi kosong; lihat [runbook](docs/operations.md). Untuk menghentikan stack lokal dan menyimpan volume, gunakan `COMPOSE_PROJECT_NAME=cash-dev docker compose -p cash-dev --env-file .local/stack.env -f docker-compose.yml -f docker-compose.dev.yml stop`.

## Operasi satu VPS

Fresh deploy produksi dari root monorepo (`make deploy PRODUCT=cash`) meminta email dan kata sandi admin setelah layanan sehat, hanya jika belum ada admin. `make admin PRODUCT=cash` adalah cadangan; update tidak meminta kredensial.

Target domain adalah `cash.mumix.biz.id`. Dari root monorepo, `make config PRODUCT=cash` membuat `apps/cash/.env` (0600) sesuai [.env.example](.env.example), sementara state rilis otomatis dibuat di `apps/cash/.state/cash` (0700). Pertahankan `.env` dan `.state/` saat update. Gunakan checkout produksi terpisah dari pengembangan lokal. Siapkan secret, batas CPU/memori, backup SFTP/GPG dan vhost sesuai [runbook deployment dan pemulihan](docs/operations.md). Periksa hasil gate pada revisi rilis dan [acceptance criteria](docs/acceptance-criteria.md).

| Perintah | Hasil |
|---|---|
| `make dev`, `make test` | Lingkungan lokal dan regresi sintetis |
| `make build` | Dua image bertag SHA untuk runtime dan operator |
| `make deploy`, `make update` | Menjalankan rilis dari checkout dan image yang cocok, memeriksa schema dan readiness |
| `make status`, `make logs` | Kesehatan service, ringkasan operasional dan log frontend |
| `make backup` | Snapshot konsisten terenkripsi yang diverifikasi di SFTP |
| `CASH_PROJECT=cash-restore-<id> ARCHIVE=<nama.gpg> make restore` | Pemulihan ke project baru dengan pemeriksaan objek dan ledger |
| `make rollback` | Pemulihan image jika identitas image dan histori schema cocok |
| `make security` | Audit lockfile, pemindaian source, rahasia dan image |

## Verifikasi

Gunakan database dan bucket lokal khusus uji. Suite membuat beberapa akun sintetis, paket dan objek bukti privat. Seluruh data uji menggunakan domain `example.invalid` dan kredensial acak.

```sh
npm ci
npm exec -- playwright install --with-deps chromium
make test
sh infra/secret-scan.sh
npm audit --audit-level=high
```

Chromium sistem dapat dipilih dengan `CHROMIUM_PATH=/path/ke/chromium make test`. E2E menjalankan sendiri server hasil production build di port 3000 sehingga port itu harus kosong. Untuk menjalankan gate secara terpisah:

```sh
make migrate
npm run lint
npm run typecheck
npm run test:unit
sh infra/local.sh test npm run test:integration
sh infra/local.sh test npm run test:security
npm run build
sh infra/local.sh test npm run test:e2e
```

`npm run start` melayani bundle standalone sesudah build (gunakan `sh infra/local.sh runtime npm run start` untuk konfigurasi lokal). `GET /api/health/live` memeriksa proses. `GET /api/health/ready` mengembalikan 200/503 dari pemeriksaan role database runtime, schema reporting, MinIO dan ClamAV. Pipeline PR menjalankan gate otomatis dan pemindaian image. Playwright menyimpan artefak pengujian sesuai konfigurasi dan skenario di `tests/e2e`.

## Struktur dan perubahan data

- `src/app` berisi halaman, formulir dan HTTP handler. `src/modules` menangani auth, customer-admin, subscription, tenant, finance, transparency, report dan audit. `src/shared` menangani validasi environment, akses Prisma, transport HTTP dan storage.
- Model relasional berada di [prisma/schema.prisma](prisma/schema.prisma). SQL otoritatif untuk RLS, trigger dan GRANT ada di [prisma/migrations](prisma/migrations).
- Terapkan migrasi melalui `npm run db:migrate` dengan kredensial operator. Verifikasi migrasi tertunda dan backup terenkripsi DB beserta private objects sebelum perubahan environment berisi data. Jika rilis aplikasi gagal, gunakan image sebelumnya hanya jika kompatibel. Pertahankan data serta histori audit dan lakukan perbaikan schema melalui migrasi maju yang direview. Restore terisolasi dan target RPO/RTO merupakan gate produksi.

## Spesifikasi

[Proses bisnis](docs/business-process.md) · [Arsitektur](docs/architecture.md) · [Keamanan](docs/security.md) · [Desain data](docs/database-design.md) · [Atribusi dan batas penggunaan referensi](docs/migration-reference.md) · [UI/UX](docs/ui-ux.md) · [Testing](docs/testing.md) · [Acceptance criteria](docs/acceptance-criteria.md)

### Reset password admin produksi

Setelah rilis yang mendukung reset terpasang, jalankan dari root monorepo `make reset-password PRODUCT=cash` pada terminal privat. Masukkan email/username admin aktif, password baru, dan ulangi password. Password dikirim melalui stdin, bukan argumen; sesi lama dicabut. Target ini tidak membuat akun, mengaktifkan akun nonaktif, atau mereset akun pelanggan. `make admin` tetap hanya bootstrap. Jika checkout belum cocok dengan rilis, jalankan update produk terlebih dahulu.
Reset lokal dan produksi langsung membatalkan kode lama dan mencatat audit operator. Form dan endpoint aktivasi lama telah dihentikan.

Sebelum memperbarui instalasi lama, operator harus memeriksa akun aktif tanpa hash kata sandi melalui koneksi migrator privat (`SELECT role, count(*) FROM accounts WHERE status='ACTIVE' AND password_hash IS NULL GROUP BY role;`). Jika ada, terbitkan ulang kata sandi sementara pelanggan melalui admin atau reset kata sandi admin melalui operator. Jangan menampilkan kode lama atau menghapus akun. Akun tertangguh yang belum memiliki kata sandi memerlukan reset setelah dipulihkan. Tidak diperlukan migrasi schema; histori audit dan tabel lama tetap dipertahankan.
