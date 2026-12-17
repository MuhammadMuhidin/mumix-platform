# MUMIX KAS

**Kesiapan produksi:** verifikasi seluruh gate pada revisi rilis; audit 28 November 2026 adalah bukti historis (NO-GO), bukan status saat ini. Lihat [bukti audit pada revisi terdokumentasi](https://github.com/MuhammadMuhidin/mumix-platform/blob/9d1aaa603ebd12165e6b038c41374710428f7012/apps/cash/docs/production-readiness-report.md). Verifikasi ulang AC-01–AC-20, scan image, pemulihan dan persetujuan pemilik sebelum menyatakan siap produksi.

Aplikasi kas bersama untuk bendahara. Dashboard pelanggan mencakup saldo kas, ledger, anggota, kategori, jenis iuran, riwayat tarif, tagihan, tunggakan dan aktivitas. Portal `/member/[slug]` menampilkan data kas yang dipilih bendahara. Laporan privat dan publik mendukung pemilihan periode serta unduhan PDF dan CSV. Spesifikasi produk dan batas peran ada di [AGENTS.md](AGENTS.md).

**Panduan:** [Development](#menjalankan-dari-checkout-baru) · [Operasi VPS](#runbook-vps-mumix-cash) · [Kontrak bisnis](#proses-bisnis-dan-batas-produk) · [Arsitektur](#arsitektur) · [Desain data](#desain-data-db) · [Keamanan](#security-baseline-sec) · [UI/UX](#uiux) · [Pengujian](#testing-dan-verification) · [Kriteria rilis](#acceptance-criteria--release-gate) · [Atribusi](#atribusi-dan-batas-penggunaan-referensi).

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
| Pemindai | `CLAMAV_HOST` dan `CLAMAV_PORT` menunjuk layanan ClamAV privat. Produksi memakai `shared-scanner`; development memakai shared-dev bersama dan loopback 53310. Lihat [operasi shared scanner](../../infra/scanner/README.md). Pemindai harus siap saat mengunggah atau mengunduh bukti. |
| Opsional | `WHATSAPP_NUMBER` dalam format internasional tanpa tanda tambah. `TRUST_PROXY_IP=yes` hanya di belakang ingress tunggal yang **menimpa** X-Real-IP dan mencegah akses langsung ke app |

Generator development menghasilkan password hex yang aman di URL. Untuk secret eksternal, percent-encode komponen password di connection string. Jalankan proses aplikasi hanya dengan env runtime. Compose memberikan password migrator hanya ke inisialisasi DB. Aplikasi yang dijalankan lewat `make dev` membaca env runtime melalui wrapper. Jangan source seluruh env operator ke shell yang menjalankan Next.

`docker-compose.yml` memakai project `cash`, named volumes dan network privat. Frontend modular monolith mendengarkan port 3000. File override development mengekspos PostgreSQL (55432) dan MinIO (59000) hanya ke loopback untuk CLI/test lokal. Override development memakai project `cash-dev`; produksi memakai `cash`, named volumes privat dan frontend non-root pada network proxy eksternal. Drill dan restore memakai project unik. Nama container mengikuti `<project>-<service>`. Peralihan dari project produksi lama merupakan instalasi kosong; lihat [runbook](#runbook-vps-mumix-cash). Untuk menghentikan stack lokal dan menyimpan volume, gunakan `COMPOSE_PROJECT_NAME=cash-dev docker compose -p cash-dev --env-file .local/stack.env -f docker-compose.yml -f docker-compose.dev.yml stop`.

## Operasi satu VPS

Fresh deploy produksi dari root monorepo (`make deploy PRODUCT=cash`) meminta email dan kata sandi admin setelah layanan sehat, hanya jika belum ada admin. `make admin PRODUCT=cash` adalah cadangan; update tidak meminta kredensial.

Target domain adalah `cash.mumix.biz.id`. Dari root monorepo, `make config PRODUCT=cash` membuat `apps/cash/.env` (0600) sesuai [.env.example](.env.example), sementara state rilis otomatis dibuat di `apps/cash/.state/cash` (0700). Pertahankan `.env` dan `.state/` saat update. Gunakan checkout produksi terpisah dari pengembangan lokal. Siapkan secret, batas CPU/memori, backup lokal (default) atau off-site SFTP/GPG dan vhost sesuai [runbook deployment dan pemulihan](#runbook-vps-mumix-cash). Periksa hasil gate pada revisi rilis dan [acceptance criteria](#acceptance-criteria--release-gate).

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

`npm run start` melayani bundle standalone sesudah build (gunakan `sh infra/local.sh runtime npm run start` untuk konfigurasi lokal). `GET /api/health/live` memeriksa proses. `GET /api/health/ready` mengembalikan 200/503 dari pemeriksaan role database runtime, schema reporting dan MinIO. Scanner yang tidak tersedia hanya memblokir akses berkas terkait, bukan readiness aplikasi. Gate CI dan pemindaian image dijalankan melalui workflow_dispatch selama trigger otomatis dinonaktifkan; lihat [CI platform](../../README.md#pengembangan-dan-rilis). Playwright menyimpan artefak pengujian sesuai konfigurasi dan skenario di `tests/e2e`.

### Email akun pelanggan

Pembuatan akun dari **Pelanggan** menyimpan akun dan kasnya, token pengaturan 24 jam, serta antrean email terenkripsi dalam satu transaksi. Pelanggan mengatur kata sandi melalui email dan masuk melalui `/login`. Gunakan **Lupa kata sandi?** untuk menerbitkan tautan reset 30 menit. Admin dapat menerbitkan atau mengirim ulang tautan reset, serta mengirim ulang tautan pengaturan untuk akun yang menantikannya. Perubahan kata sandi mencabut seluruh sesi akun di transaksi yang sama. Akun aktif dengan paket kedaluwarsa tetap dapat memakai reset. Aktivasi, perpanjangan dan status paket mengikuti alur langganan. Admin masuk melalui `/login?area=admin`. [Siklus akun pelanggan dan implikasi migrasi](../../README.md#siklus-kata-sandi-akun).

Runtime Next.js standalone memproses antrean dengan role `cash_control`, tanpa akses baru bagi `cash_tenant` atau `cash_public`. Ikuti [operasi SMTP](../../README.md#siklus-kata-sandi-akun) untuk konfigurasi pusat, kunci outbox Cash dan verifikasi dari container. `APP_ORIGIN` menentukan origin tautan serta validasi mutasi. Status **Diterima server email** berarti SMTP mengonfirmasi penerimaan pesan. Regresi membaca antrean yang dienkripsi dengan kunci sintetis pada database disposable sehingga setiap tes berjalan tanpa Gmail.

## Struktur dan perubahan data

- `src/app` berisi halaman, formulir dan HTTP handler. `src/modules` menangani auth, customer-admin, subscription, tenant, finance, transparency, report dan audit. `src/shared` menangani validasi environment, akses Prisma, transport HTTP dan storage.
- Model relasional berada di [prisma/schema.prisma](prisma/schema.prisma). SQL otoritatif untuk RLS, trigger dan GRANT ada di [prisma/migrations](prisma/migrations).
- Terapkan migrasi melalui `npm run db:migrate` dengan kredensial operator. Verifikasi migrasi tertunda dan backup DB beserta private objects (lokal pada filesystem terenkripsi atau off-site GPG/SFTP) sebelum perubahan environment berisi data. Jika rilis aplikasi gagal, gunakan image sebelumnya hanya jika kompatibel. Pertahankan data serta histori audit dan lakukan perbaikan schema melalui migrasi maju yang direview. Restore terisolasi dan target RPO/RTO merupakan gate produksi.

## Reset password admin produksi

Jalankan `make reset-password PRODUCT=cash` sesuai [runbook pemulihan admin](../../infra/README.md#pemulihan-admin).
Reset lokal dan produksi langsung membatalkan kode lama dan mencatat audit operator. Form dan endpoint aktivasi lama telah dihentikan.

Sebelum memperbarui instalasi lama, operator harus memeriksa akun aktif tanpa hash kata sandi melalui koneksi migrator privat (`SELECT role, count(*) FROM accounts WHERE status='ACTIVE' AND password_hash IS NULL GROUP BY role;`). Jika ada, terbitkan ulang kata sandi sementara pelanggan melalui admin atau reset kata sandi admin melalui operator. Jangan menampilkan kode lama atau menghapus akun. Akun tertangguh yang belum memiliki kata sandi memerlukan reset setelah dipulihkan. Tidak diperlukan migrasi schema; histori audit dan tabel lama tetap dipertahankan.

## Proses bisnis dan batas produk

### BP-01 Role dan kepemilikan
| Aktor | Wewenang | Larangan |
|---|---|---|
| ADMIN MUMIX | Akun, paket, masa aktif, aktivasi/suspensi, reset kredensial, monitoring operasional | Membaca data privat, impersonasi, membuat/mengubah ledger pelanggan |
| CUSTOMER | Bendahara: identitas kas, anggota, kategori, saldo awal, transaksi, iuran, pembayaran, verifikasi, laporan, transparansi | Akses kas lain, role/admin, mengatur entitlement sendiri |
| Pengunjung | Baca DTO publik, kirim bukti jika diaktifkan | Login sebagai anggota, baca file privat, posting uang |

Hanya ADMIN dan CUSTOMER adalah role akun. Anggota merupakan record bisnis, bukan akun. Baseline satu CUSTOMER memiliki satu tenant/kas; jangan gunakan slug sebagai primary key. Tidak ada B2B2C atau reseller. Admin aplikasi dan operator infrastruktur adalah trust boundary yang berbeda; akses operator DB wajib dibatasi dan diaudit.

### BP-02 Onboarding dan langganan
Landing -> pilih paket -> pesan WhatsApp admin (nomor konfigurasi) -> verifikasi pembayaran langganan manual -> ADMIN buat akun dan tenant secara atomik, beri akses onboarding aman -> CUSTOMER login -> atur kas -> publikasikan portal.
Tidak ada self-registration. Tidak kirim password permanen melalui chat; gunakan kata sandi sementara yang dibuat server, paksa ganti password, revoke session ketika reset. Bootstrap ADMIN melalui mekanisme one-time terkontrol, tanpa default password.

Akun: ACTIVE/SUSPENDED; tenant portal: DRAFT/PUBLISHED/ARCHIVED; entitlement: PENDING/ACTIVE/EXPIRED/REVOKED (efektif berdasarkan waktu server). Pisahkan state ini; jangan campur masa aktif dengan slug. Paket/masa aktif ditentukan admin, tanpa harga hardcoded. Catat event aktivasi, perpanjangan, pencabutan dan aktor. Pembayaran langganan MUMIX tidak boleh masuk ledger kas pelanggan.
- Draft: CUSTOMER aktif boleh konfigurasi dan mencatat transaksi; portal tidak publik.
- PUBLISHED + entitlement aktif + akun aktif: portal dapat dibuka sesuai setting publik.
- EXPIRED: default aman yang diusulkan, akses privat pelanggan read-only dan export; portal dan upload publik nonaktif; slug tetap dimiliki. Perpanjangan memulihkan akses bila akun aktif dan portal published. Tidak mengubah histori.
- SUSPENDED/REVOKED: blok mutasi dan akses publik; akun suspended tidak boleh login, sesi dicabut. Pemulihan melalui admin. Export saat suspended hanya lewat kebijakan yang disetujui, bukan bypass.
- ARCHIVED: portal off; histori disimpan, slug tidak dialokasikan ulang. Tidak ada delete tenant otomatis karena expiry.

### BP-03 Cashflow
Saldo = jumlah pemasukan posted - jumlah pengeluaran posted, termasuk saldo awal yang direkam sebagai entri berjenis opening, dan reversal. Nilai uang integer rupiah positif, direction menentukan tanda. Catat tanggal efektif, waktu sistem, kategori, deskripsi, aktor, referensi dan lampiran opsional. Saldo awal maksimal satu entri per kas, default nol, koreksi melalui reversal. Kas boleh defisit dengan peringatan (default usulan, bukan saldo rekening bank).
Transaksi posted tidak diedit atau dihapus; koreksi = reversal penuh yang tertaut ke original, lalu transaksi pengganti bila perlu. Satu reversal per original; reversal tidak direversal lagi. Semua mutasi atomik dan idempotent; tidak menyimpan saldo yang bisa diedit.

### BP-04 Anggota, iuran dan tagihan
Anggota: kode unik per tenant, nama, tanggal bergabung, status aktif/nonaktif; field privat seperlunya. Tidak ada house/trash hardcoded. Jenis iuran configurable, sekali bayar atau bulanan pada baseline; nominal IDR dan tanggal berlaku. Tagihan dibuat berdasarkan jadwal dan keanggotaan pada tanggal jatuh tempo. Tarif baru tidak mengubah snapshot tagihan lama. Saat tanggal nonaktif ditetapkan, tagihan belum lunas di luar masa keanggotaan dibatalkan dan akses pengiriman buktinya ditutup.
Tagihan berstatus unpaid, paid, atau void. Jatuh tempo menentukan status overdue. Pembayaran parsial ditunda untuk baseline. Balikkan pembayaran sebelum membatalkan tagihan yang sudah lunas. Bendahara dapat menerbitkan tagihan pengganti secara eksplisit untuk anggota yang memenuhi syarat pada tanggal jatuh tempo, dengan tarif yang berlaku pada tanggal tersebut. Tagihan lama tetap tercatat sebagai void dan hanya satu tagihan per anggota, jenis iuran, dan periode yang dapat berlaku. Pembuatan tagihan reguler melewati periode yang sudah tercatat, termasuk tagihan void.

### BP-05 Pembayaran dan bukti
Pembayaran manual (tunai/transfer) atau hasil review bukti. Satu payment dapat mengalokasikan nominal penuh ke beberapa tagihan dari anggota dan tenant sama; pencatatan massal membentuk payment terpisah per anggota secara atomik; total alokasi = total bayar; satu pemasukan ledger per payment. Tidak ada wallet/deposit saldo bebas. Booking mencatat reservasi tagihan mendatang, tidak menambah saldo sebelum dana diterima; pembayaran periode depan menambah saldo pada tanggal penerimaan aktual, bukan bulan tagihan. Tunggakan memakai tagihan yang belum lunas dan sudah jatuh tempo, bukan sekadar selisih bulan.
Bukti publik bersifat opsional. Pengiriman mandiri (satu opt-in, default OFF) memungkinkan pencarian tagihan melalui kode anggota yang sudah dikenal dan satu bukti untuk maksimal 50 tagihan anggota yang sama. Tidak ada penerbitan kode unggah. Portal lama yang belum menyetujui pencarian tagihan tetap tertutup sampai bendahara mengaktifkan fitur; bukti historis tidak dihapus. Kode anggota adalah pengenal, bukan autentikasi; nama/status/kuitansi hanya dipublikasikan setelah izin dan pengaturan terpisah. Pengunjung mengirim bukti -> PENDING -> CUSTOMER approve/reject. Approval hanya setelah verifikasi dana nyata, atomik dengan payment, allocations dan ledger; rejection tidak menambah saldo. Retry/concurrent approve tidak boleh posting dua kali; bukti konflik dilaporkan dan tidak otomatis di-approve. Reversal payment atomik membalik ledger dan membuka kembali tagihan yang masih memenuhi masa keanggotaan pada tanggal jatuh tempo. Tagihan di luar masa keanggotaan menjadi void dan bukti tetap tercatat sebagai riwayat.

### BP-06 Transparansi, slug, laporan
Pelanggan memilih slug dan preview sebelum publikasi. Format ASCII lowercase, 3–50, satu hyphen sebagai pemisah, unique global, reserved system names. Slug dikunci setelah publikasi dan tidak pernah diberikan ke kas lain. URL /member/[slug]. Portal opt-in dengan public DTO allowlist, noindex default, status publik dan entitlement diperiksa di setiap endpoint. Nama/status anggota tidak terbuka default; publikasi identitas perlu keputusan eksplisit pemilik kas dan dasar pemrosesan yang sesuai. Bukti transfer asli, kontak, audit internal selalu privat. Laporan privat PDF/CSV (format Excel-compatible) dan laporan publik hanya dari DTO terizinkan. Filter tanggal/periode konsisten, saldo awal/akhir dan reversal jelas.

### BP-07 Di luar baseline
Approval bertingkat, iuran sampah khusus, timeline, pengaduan, Telegram/WAHA, akun anggota, multi-kas per akun, payment gateway, multi-currency, akuntansi double-entry penuh, cicilan/partial payment, impor data riil Kas Amarta.

### Keputusan terbuka untuk pemilik
Usulan yang dipakai sementara: satu kas per akun, pemesanan WA/aktivasi manual, expired read-only privat dan portal off, defisit diperbolehkan, full settlement per tagihan, publikasi nama opt-in, PDF + CSV. Konfirmasi sebelum production: paket/harga/durasi, kebijakan retensi/penghapusan/ekspor akun suspended, batas storage, kebijakan publikasi data pribadi, RPO/RTO, domain/DNS dan MFA admin (target production). Jangan mengarang nilai komersial atau melakukan pemrosesan data asli sebelum keputusan terkait disetujui.

#### Persetujuan untuk rilis produksi

| Keputusan | Pemilik keputusan | Bukti yang masih dibutuhkan |
|---|---|---|
| Harga, durasi dan isi paket | Pemilik produk | Daftar paket dan persetujuan penawaran |
| Retensi DB, file, audit, backup serta hak ekspor/hapus saat suspended | Pemilik produk dan penanggung jawab privasi | Privacy notice, dasar pemrosesan, jadwal retensi dan alur permintaan pengguna |
| Kuota storage dan tindakan saat penuh | Produk dan operasi | Angka per paket, kapasitas VPS terukur dan perilaku upload saat batas tercapai |
| RPO/RTO dan jadwal backup | Pemilik layanan dan DBA | Toleransi kehilangan data/downtime, penanggung jawab on-call dan hasil drill sesuai skala nyata |
| DNS/TLS cash.mumix.biz.id | Pengelola DNS dan ingress | A/AAAA, penanggung jawab sertifikat, rencana cutover dan validasi eksternal |
| MFA admin | Pemilik keamanan | Faktor, enrollment, recovery dan persetujuan kebijakan. Implementasi MFA admin masih terbuka |
| Penyedia penyimpanan privat | Pemilik keamanan dan operasi | Pilihan build MinIO dengan dukungan serta perbaikan advisory, verifikasi lisensi dan kompatibilitas S3 |
| Review rilis | Reviewer independen | Pemeriksaan privilege, integritas finansial, restore, rekomendasi ASVS dan persetujuan gate |

Konfirmasi keputusan yang relevan dengan bukti persetujuan pemilik sebelum rilis; tabel bukan bukti persetujuan aktual.

### Siklus kata sandi akun

Ikuti [siklus kata sandi platform](../../README.md#siklus-kata-sandi-akun).
- Satu formulir login email dan kata sandi untuk semua akun. Kode aktivasi lama dihentikan; sebelum rilis, periksa akun aktif tanpa hash dan terbitkan ulang kata sandi sementara pelanggan atau reset kata sandi admin melalui operator. Lihat bagian Reset password admin produksi.

## Arsitektur

### Keputusan dasar
Modular monolith, Next.js App Router + TypeScript strict, PostgreSQL + Prisma, private S3-compatible storage (MinIO), Docker Compose single VPS + reverse proxy HTTPS. Pin versi yang didukung dan diuji, lockfile wajib. Jangan copy stack Supabase/Cloudflare R2 dari referensi. Aplikasi independen dari produk MUMIX lain; tidak berbagi database bisnis, volume, credential atau deployment. Tidak ada SSO lintas produk pada baseline. Integrasi MUMIX berupa link konfigurasi; jangan ubah repo lain.

### Boundary
- app: route/page/controller tipis, server-only authorization, DTO.
- modules: `auth`, `customer-admin`, `tenant`, `subscription`, `finance` (member, billing, ledger, payment, proof, receipt, reconciliation), `transparency`, `report`, dan `audit`.
- shared: validation, money/date, error, db transaction context, storage abstraction, observability. Hindari shared dumping ground.
- Dependency: UI/controller -> application service -> domain rules/repository ports -> infrastructure. Jangan saling menulis tabel domain lewat controller; payment orchestrates ledger dalam satu transaction context. Domain calculation murni diuji terpisah. Jangan expose Prisma models langsung ke browser.

Struktur produk: `src/app`, `src/modules`, `src/shared`, `prisma/migrations`, `tests/`, `infra/`, `README.md`, `Dockerfile`, `docker-compose.yml` dan `Makefile`. Orkestrasi CI platform berada di `../../.github/workflows/ci.yml`.

### Routing dan namespace
| Route | Boundary |
|---|---|
| /, /login | public landing/login |
| /admin/* | ADMIN |
| /dashboard/* | CUSTOMER |
| /member/[slug]/* | public projection, slug resolution |
| /api/auth/* | auth endpoints |
| /api/admin/* | ADMIN service |
| /api/customer/* | CUSTOMER service, tenant derived from session |
| /api/public/[slug]/* | anonymous read allowlist; narrowly scoped proof submit |
| /api/health/* | minimal liveness, restricted readiness details |

Tidak ada /[slug] root catch-all. Namespace /member bukan role atau auth boundary. Implement route guard untuk UX dan guard di setiap server action/handler/repository untuk keamanan. Slug resolver bukan authorization privat. Reserved slug registry terpusat, termasuk subroute sistem kini/masa depan; test benturan. Konsisten route canonical lowercase, jangan accept encoded separators, path traversal atau unicode lookalike. Normalize sekali dengan aturan eksplisit; database unique/check dan constraint canonical.

### Data flow dan tenancy
Request -> verify session -> role + account + entitlement -> tenant derived from verified identity -> transaction-local tenant context -> RLS + explicit query filter -> domain service -> allowlisted DTO.
Public: slug registry minimal (ID/status, tidak memberi data privat) -> verify published/active -> tenant context untuk public projection -> DTO allowlist. Gunakan DB role terbatas untuk resolver/admin metadata; jangan beri role public akses arbitrer ke ledger. Tidak gunakan global mutable tenant context. Semua raw SQL parameterized.
Tenant data ID immutable. Query, object paths, background work, cache keys dan export scoped tenant. Baseline cache privat no-store; public juga no-store sampai invalidation/visibility benar-benar teruji.

### Infrastruktur dan operasional
- Reverse proxy TLS; hanya app/proxy yang diekspos. Postgres, MinIO admin/API pada network privat; signed upload/download melalui aplikasi atau endpoint terbatas yang tervalidasi. Non-root app, read-only FS bila memungkinkan, health check tanpa data/secret.
- Pisahkan DB migrator dan runtime roles, env/secrets dev/staging/prod, database/storage per environment, persistent named volumes terisolasi dengan project name jelas. Tidak ada host-wide prune/reset. Gunakan resource limits yang cocok VPS, bukan angka hardcoded.
- Gate CI (manual selama trigger PR/push dinonaktifkan): install frozen lockfile, lint/typecheck, unit/integration, build, security scan (E2E lokal terpisah). Least privilege workflows; pin actions, jangan expose secret pada PR fork. Deploy eksplisit setelah review, concurrency lock, image immutable tag/digest, migration terkontrol, health check dan rollback yang mempertimbangkan kompatibilitas schema.
- Makefile produk menyediakan dev/test/build/deploy/update/backup/restore; operasi produksi mengikuti runbook. Bootstrap/admin reset command harus aman. Backup DB dan objek privat lokal sebagai default sebelum migrasi, off-site GPG/SFTP opsional; gunakan media terenkripsi dan restore drill pada environment terpisah. Backup lokal tidak melindungi kehilangan VPS. RPO/RTO disetujui sebelum launch; jangan klaim backup valid hanya dari exit code.
- Structured logs request ID, latensi, error rate, storage/database health, tanpa PII/secret. Audit domain berbeda dari log operasional. Alert untuk error, disk, failed login, backup failure. Jangan tambah worker/Redis sampai beban atau kebutuhan reliabilitas membuktikan perlu; job sederhana dapat memakai PostgreSQL dengan lock/idempotency.

### Perubahan arsitektur
Keputusan besar dicatat ADR (konteks, alternatif, tradeoff, migration/rollback, approval). Jangan freeze versi library selamanya; lakukan review dependency rutin. Infrastruktur terpisah per environment adalah default, bukan DB per customer. Target security ASVS Level 2 dengan bukti, bukan sertifikasi otomatis.

## Desain data (DB)

Logical model, bukan migration SQL final. Codex wajib menerjemahkan ke Prisma + SQL migration (RLS/check/composite FK/trigger bila dibutuhkan), kemudian verifikasi pada PostgreSQL nyata. Semua PK opaque UUID atau equivalent; slug tidak menjadi FK. Control plane dan tenant-owned data dibedakan.

| Entitas | Fungsi dan invariant utama |
|---|---|
| users | role ADMIN/CUSTOMER, normalized email unique, password hash, status |
| sessions | token hash unique, user FK, expires/revoked timestamps |
| tenants | immutable ID, customer owner unique, identity, timezone, portal status |
| slug_registry | canonical slug unique, tenant FK, locked_at, tombstone; no reuse |
| plans | configurable product metadata including public description (200 characters), no invented seed price |
| subscriptions | tenant, plan snapshot, starts/ends, revoked; no overlapping effective active grants |
| subscription_events | append-only activation/renewal/revocation, actor/time |
| members | tenant, member_code unique scoped, join/deactivate dates, private attributes |
| categories | tenant, type INCOME/EXPENSE, label, archive |
| ledger_entries | tenant, direction, amount, effective_date, posted_at, category, public description optional, private note, actor, source link, reversal_of |
| contribution_types | tenant, recurrence ONCE/MONTHLY, config |
| contribution_rates | tenant, contribution type, amount, valid-from, nonoverlap |
| invoices | satu tagihan non-void per tenant/member/contribution/period, snapshot nominal, tanggal jatuh tempo, riwayat void |
| payments | tenant/member, amount, received_date, posted_at, method, reference, reversal state derived |
| payment_allocations | tenant/payment/invoice, amount, unique payment+invoice; only one effective settlement per invoice |
| payment_proofs | tenant, scoped member/invoice or invoice set, status PENDING/APPROVED/REJECTED, reviewer, payment link |
| proof_tokens | referensi historis hash unique, tenant, scope, expiry, revocation; penerbitan baru dinonaktifkan |
| attachments | tenant, opaque storage key, kind, size, verified MIME, scan state, ownership link |
| visibility_settings | tenant, default restrictive, field-level explicit public permissions |
| idempotency_records | tenant, operation, key, fingerprint, result reference, unique scope |
| tenant_audit_events | tenant, actor, action, resource, safe before/after, timestamp, request ID |
| admin_audit_events | platform events only, no private tenant ledger details |

### DB-01 Relational constraints
Every tenant-owned row tenant_id NOT NULL. Parent has unique (tenant_id,id); child FK (tenant_id,parent_id) to that key, including allocations/proofs/ledger references. Add indexes matching tenant + date/order/status; unique constraints must include tenant except globally unique slug and identity keys. Soft archive instead of deleting referenced member/category/type. Prevent cascading deletion of ledger, allocation, audit. Slug canonical CHECK (ASCII lowercase 3–50, hyphen separated); reserved registry or protected service, unique at database; use case-canonical stored values; transaction handles races. Retired slug never freed; draft reservations may be retained as tombstones by conservative default. Enforce state transitions/immutable locked slug via constrained write paths and DB guard where feasible.

### DB-02 Monetary rules
IDR only: BIGINT integer rupiah or NUMERIC(...,0) with explicit bound, no floating point, amount >0, reject decimals and out-of-range. JSON serialize money as decimal strings, parse strictly; format rupiah without lossy Number conversion. Date fields as DATE for effective/period date, TIMESTAMPTZ UTC for events; business timezone configurable with Asia/Jakarta default. Compute month boundaries using business timezone, not UTC slicing. Avoid balance stored as editable field.
Ledger row direction INCOME/EXPENSE and source type OPENING/DIRECT/PAYMENT/REVERSAL; unique payment source for posted income, unique reversal_of, original+reversal same tenant/opposite direction/same amount, one opening per tenant. Reversal references original and optional reason, cannot chain reversal-of-reversal. Append-only via runtime permissions/triggers as applicable; corrections recorded not overwritten. Historical dates may be allowed, audit actual posting time.

### DB-03 Atomic settlement
Within single DB transaction: verify actor/tenant/status and entitlement, lock affected invoices in stable order, check unpaid and proof pending if applicable, validate member/nominal from snapshot, reserve idempotency record, insert payment, allocations, exactly one ledger income, proof status, audit, commit. On failure rollback. Use DB constraints/locks to prevent concurrent effective settlement; e.g. separate active settlement relation unique invoice, retained historical allocations; reversal deletes active settlement relation only and adds immutable reversal event + ledger reversal, not historical allocations. Validate sums across rows in service transaction and DB constraint trigger if appropriate; test failure at each stage. Same request key + same fingerprint replays result, different fingerprint conflict; retain keys sufficiently for retry and business uniqueness permanently. Never rely only on idempotency to prevent duplicate payment.
Proof reject logs reason without payment. Manual payment with pending proof does not silently approve proof; customer resolves conflict explicitly. Payment across periods records cash on receipt date, invoices on their own due dates.

### DB-04 Reporting invariants
Balance at cutoff = sum signed posted ledger through effective date. Period opening balance = prior cumulative signed sum; closing = opening + income - expense. Reversal included in its effective period (not rewriting prior history). Tunggakan = nonvoid unpaid invoices due before as-of date with membership/rate snapshot. Report generated from consistent read snapshot and same calculation service for UI/PDF/CSV/public projection; include as-of timestamp, timezone, filters and privacy mode. Tests for zero-payment period and historical reversal. Do not derive active members or billed periods from payment rows alone.

### DB-05 Migration/restore
Versioned migrations, no db push or destructive reset production. Validate against empty and prior schema, include backup/restore and forward-fix plan; no rollback that discards posted transactions. Seed only synthetic data, no real names/addresses or credentials. Runtime least privilege and RLS from first tenant migration. Document ERD/actual DDL once implemented, reconciliation query to detect mismatched ledger and allocations; fail release on discrepancy.

## Security baseline (SEC)

Target OWASP ASVS Level 2; gunakan checklist versi yang dipilih saat implementasi dan catat bukti/gap. Tidak ada klaim compliant tanpa verification. Referensi: https://owasp.org/www-project-application-security-verification-standard/ dan https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html.

### SEC-01 Threat model
Aset: kredensial, saldo/ledger, tagihan, anggota, bukti transfer, laporan, entitlement, audit. Ancaman: IDOR/BOLA lintas tenant, privilege escalation, forged role/tenant, session theft/CSRF/XSS, SQL injection, upload malware, enumerasi anggota, replay/race payment, manipulasi saldo, data leak lewat cache/export/log, operator error, supply chain dan DoS. Trust boundary: browser publik, session pelanggan/admin, service, database runtime/migrator, object storage, operator VPS. Admin aplikasi bukan akses DBA; operator compromise di luar jaminan isolasi aplikasi dan harus dimitigasi operationally.

### SEC-02 Authentication
Argon2id dengan parameter benchmark dan OWASP guidance, library maintained; no plaintext password. Random opaque server-side session token, hash at rest, rotate login/reset, idle 30 menit + expiry absolut 12 jam (rotasi tidak memperpanjang deadline), revoke logout/suspend/reset. Cookie Secure, HttpOnly, SameSite, host-only (tanpa Domain=.mumix.biz.id), Path=/; gunakan prefix __Host- bila kompatibel. HTTPS wajib. Login error generic, rate limit account+IP secara proporsional, jangan permanent lockout yang mudah disalahgunakan. CSRF token/origin verification untuk mutasi cookie-based, tidak ada mutasi via GET. MFA admin sangat disarankan/target sebelum production; keputusan pengecualian hanya pemilik dengan risiko tercatat. Tidak menyimpan token di localStorage. Bootstrap/reset admin via mekanisme out-of-band terkontrol dan audit. Jangan gunakan default credential.

### SEC-03 Authorization
Deny by default, validasi di setiap handler/server action, termasuk file download/export/background task. Session role explicit, tidak fallback ke admin. CUSTOMER hanya tenant yang berasal dari session server; ignore/reject client tenantId. ADMIN hanya metadata akun/paket/entitlement/health, tidak akses privat ledger dan file. Cek role, tenant, objek, account, entitlement pada setiap operasi; error 404 untuk resource tenant lain/nonpublik agar tidak bocorkan existence, 401/403 untuk auth yang sesuai. Fail closed saat session/entitlement/tenant resolution gagal. Slug guard hanya routing, bukan authorization.

### SEC-04 RLS
Semua tabel tenant-owned termasuk join table memakai tenant_id NOT NULL, composite FKs, RLS policies USING dan WITH CHECK, FORCE RLS sesuai desain. Runtime app roles non-owner, NOSUPERUSER, NOBYPASSRLS, tanpa SET ROLE ke migrator. Migration/admin DB role terpisah dan tidak tersedia pada aplikasi. Set context transaction-local melalui query parameterized dan verified identity; gunakan transaksi yang menjamin koneksi sama untuk semua query (Prisma interactive transaction atau mekanisme yang diuji dengan pooling). Missing context menghasilkan no access, bukan semua data. Admin metadata role hanya akses tabel control plane, tidak tenant data. Public role hanya read projection dan narrow proof write capability; resolver terbatas slug/status, bukan query tenant bebas. Jika memakai security definer function, fixed search_path, explicit grants, revoke PUBLIC, minimal return, review/test. Jangan claim RLS melindungi dari compromised runtime/SQL injection yang bisa mengubah context; explicit filters dan parameterization tetap wajib.
Test langsung DB dengan role runtime, missing/wrong context, insert/update cross-tenant, reuse connection A->B, role owner/bypass check, public/admin privileges dan composite FK. Jangan menguji RLS hanya sebagai owner/migrator.

### SEC-05 Public exposure
Public portal aktif hanya jika published, entitlement aktif, akun aktif, konfigurasi visibility mengizinkan. Allowlist per endpoint/DTO, tidak serialize ORM model. Default: nama kas, periode, agregat saldo/pemasukan/pengeluaran dan deskripsi transaksi publik yang telah disanitasi/dipilih, tanpa private notes. Nama/status anggota default off; jangan publish contact, transfer asli, token tagihan atau audit. noindex/nofollow default, bukan access control; URL dibagikan bisa diakses siapa saja dan data dapat disalin. Jangan publish demo berisi data nyata. Rate limit public read/submit; pengiriman mandiri harus diaktifkan secara eksplisit, memakai kode anggota exact, proyeksi tagihan minimal, limit IP/tenant/anggota dan penolakan duplikasi pending. Kode anggota bukan rahasia atau bukti identitas. Detail nama, status dan kuitansi yang diizinkan dapat diakses siapa saja dengan tautan; default mati. No-store baseline, signed file URLs tidak boleh ada dalam public DTO; periksa eligibility pada request. Jangan masukkan token ke analytics/log/referrer.

### SEC-06 Upload/storage
Bukti dan receipt asli private; bucket tidak public, object key random tenant-scoped, jangan percaya filename/path dari client. Limit ukuran dan jumlah server-side, allowlist JPEG/PNG, maksimal 5 MiB dan 12 megapiksel, cek magic bytes serta MIME, reject SVG/HTML/executable/polyglot mencurigakan, quarantine hingga validasi/scanning. PDF served attachment atau isolated safe viewer, no inline active content. Scan antivirus/malware sebelum tersedia; jika scanner unavailable fail closed untuk akses file. Strip metadata gambar bila perlu, batasi decompression/pixel count. Signed URLs short-lived hanya setelah role+tenant+object authorization, hindari public caching; gunakan proxy download bila revocation segera dibutuhkan. Clean orphan uploads terkontrol dan audit, jangan delete file referenced. Bukti historis yang terikat token invoice/tenant tetap privat; penerbitan token dan jalur unggah token dinonaktifkan. Pengiriman mandiri mengikat bukti ke sekumpulan invoice dari anggota yang sama dengan composite FK, reservation idempotent dan recheck entitlement/visibility di bawah lock tenant; bounded retry dan rate limit; approval bukan upload.

### SEC-07 Web/API/supply chain
Schema validation server-side, output encoding, no unsafe HTML, CSP diuji, HSTS setelah HTTPS stabil, frame-ancestors, nosniff, referrer policy, minimal CORS same origin, no wildcard credentials. Parameterized SQL, allowlist sorting/filtering. Limit body/query/pagination, timeout dan error redaction. Dependency lockfile, secret scan, SAST/SCA, image scan dan patch review; triage temuan, high/critical unresolved block release. Tidak log password, session, proof token, signed URL atau data finansial rinci.
Secrets via env/secret manager, least privilege, rotation, backup lokal privat pada media terenkripsi, off-site GPG/SFTP opsional. Risiko kehilangan seluruh VPS tetap ada tanpa off-site. Monitor failed auth, 403/429, payment anomalies, disk, backups. Audit append-only dari app; akses audit tenant-scoped, admin audit terpisah; operator access log terpisah. Tidak mengklaim audit tamper-proof terhadap DBA tanpa mekanisme eksternal.

### SEC-08 Financial integrity
Ledger append-only, positive exact amounts, reversal link unique, database transaction untuk payment/allocation/ledger/proof/audit. Idempotency key scoped tenant+operation dengan request fingerprint, retry sama menghasilkan hasil sama, beda payload 409. Row lock/serializable dengan retry terbatas + unique constraints, bukan check-then-insert saja. Server hitung jumlah dari tagihan snapshot. Jangan percaya total, tanggal approval atau actor dari client. Subscription guard mengecek waktu server dan state di transaksi write untuk menghindari TOCTOU. Audit wajib untuk mutasi finansial; jika gagal, rollback. External object side effects tidak bagian DB transaction; stage/quarantine dan cleanup idempotent. Tidak ada uang nyata yang dipindahkan oleh aplikasi.

### SEC-09 Privacy dan release
Minimasi data, privacy notice, kebijakan retensi/ekspor/penghapusan yang disetujui pemilik, mekanisme permintaan subjek data; jangan menetapkan kepatuhan hukum tanpa review. Backup/restore drill, security test dan review independen sebelum production. Jangan deploy data nyata jika gap kritis atau keputusan privacy/retention belum diselesaikan.

Pencarian privat dashboard memakai POST dengan CSRF dan cookie terenkripsi, terikat sesi dan view (30 menit), tanpa kata kunci pada URL atau log aplikasi. Filter biasa/pagination tetap di URL. Cookie tidak dapat digunakan setelah session berubah. Jangan log Cookie pada ingress. SessionStorage percobaan finansial hanya menyimpan hash payload terkanonisasi dan UUID per kas; bukan payload, token atau kata sandi. Retry lintas reload hanya dijamin pada tab yang sama dan payload sama; jangan membuka ulang transaksi ambigu sebagai transaksi baru sebelum memeriksa ledger.

## UI/UX

Brand MUMIX KAS, bahasa Indonesia, mobile-first, desktop nyaman. Desain original generik untuk bendahara, tidak membawa identitas Amarta. Jangan memunculkan data nyata sebagai demo, harga fiktif atau klaim fitur belum tersedia. Gunakan konfigurasi admin untuk paket dan WA CTA. Tampilan minimal, fokus ke angka, status, aksi yang jelas, accessible.

### Halaman
- Landing: value proposition transparansi, fitur inti, paket aktif dari DB (urut harga total naik), deskripsi publik yang dapat diubah admin (maksimal 200 karakter; jika kosong atau hanya spasi, deskripsi tidak ditampilkan), harga pembanding dicoret dan hemat terhadap paket 30 hari jika tersedia, ekuivalen bulanan untuk periode standar, detail fitur dan CTA bersama design-system, cara pesan WA, FAQ, login. Tidak ada signup mandiri atau checkout otomatis.
- Login: label jelas, error generic, keyboard friendly, loading dan disabled submit; reset melalui admin sesuai alur aman.
- Admin: Ringkasan, Pelanggan, Paket (daftar diurutkan berdasarkan harga total sebelum paginasi), Langganan, Monitoring, Pengaturan. Tidak ada transaksi privat pelanggan. Buat akun, aktivasi/perpanjangan, suspend/reset dengan konfirmasi dan audit.
- Customer: Ringkasan, Cashflow, Anggota, Iuran, Pembayaran (termasuk Verifikasi), Laporan, Aktivitas, Transparansi, Pengaturan. Ringkasan saldo, pemasukan/pengeluaran, tunggakan, status masa aktif. Jangan sediakan field edit saldo.
- Transparansi /member/[slug]: identitas kas, periode, saldo dan ringkasan, transaksi publik, status iuran agregat, optional proof submission dengan token valid, public report hanya jika enabled. Preview sebagai pengunjung dengan DTO identik; jangan expose draft melalui public route.
- Expired: status dan CTA perpanjangan, read-only private dan export; publik generik tidak tersedia. Suspended: pesan generik tanpa data privat. Not found, empty, loading, retry dan error states konsisten.

### Detail interaksi
Slug live preview, server availability check tidak dianggap reservasi, validasi submit authoritative; confirm publikasi menjelaskan slug permanen dan data publik. Toggle visibility default off untuk identitas anggota; preview dampak sebelum save. Konfirmasi reversal dan approval menampilkan nominal, periode, anggota, alasan, konsekuensi; submit idempotency dan disabled saat proses. Jangan melakukan optimistic update pada saldo. Toast tidak menutupi navigasi atau menyebabkan scroll jump; focus management dialog; loading skeleton; mobile no horizontal overflow kecuali tabel terkontrol. Filter/search/pagination server-side; export memakai filter yang sama dan jelas mode publik/privat.

### Aksesibilitas
Target WCAG 2.2 AA untuk alur inti: semantic headings, label input, focus visible, keyboard, screen-reader status/error, contrast, touch target, reduced motion. Warna bukan satu-satunya penanda status. Format IDR dan tanggal lokal konsisten, angka negatif jelas. Uji viewport 390x844 dan 1440x900, slow network dan error; tidak ada visual claim sebelum screenshot/inspection.

## Runbook VPS Mumix Kas

### Persiapan dan batas akses

Gunakan Linux dengan Docker Engine, BuildKit, Compose v2.24.4 atau lebih baru, Python 3.11+, Make, Git, OpenSSH, GnuPG dan Nginx Proxy Manager (NPM) pada network `proxy`. Build dan regresi memakai Node 24 dan npm. Runner dan VPS harus memakai arsitektur image yang sama. Operator Docker dapat membaca credential container dan data tenant. Batasi akses SSH dan Docker ke operator yang ditunjuk, catat perubahan dan pisahkan akun SFTP backup dari pengelola aplikasi. Siapkan filesystem terenkripsi untuk Docker dan staging. Ukur ruang untuk bucket lengkap, dump, ciphertext, salinan verifikasi, restore kedua dan dua rilis image.

1. Pilih SHA yang selesai direview. Checkout SHA tersebut di direktori produksi permanen. Dari root monorepo, jalankan `make config PRODUCT=cash` sebagai operator pemilik checkout. State privat dibuat otomatis di `apps/cash/.state/cash` (0700), tanpa sudo. Pada instalasi kosong file dibuat otomatis; isi anggaran sebelum mengulang config. File `apps/cash/.env` berizin 0600, tidak masuk Git atau build context. Generator menolak menimpa file yang sudah ada. Drill/restore tetap memakai `stack.env` privat di direktori state masing-masing. Jangan gunakan checkout produksi untuk pengembangan lokal.
2. Isi `FRONTEND_CPUS/FRONTEND_MEMORY`, `POSTGRES_CPUS/POSTGRES_MEMORY`, `MINIO_CPUS/MINIO_MEMORY` sesuai kapasitas yang tersedia setelah OS, proxy dan layanan lain. CPU berupa angka positif, memori memakai satuan m atau g. Nama APP/DB/STORAGE lama tetap diterima, jangan gabungkan nama lama dan baru untuk limit yang sama. Gunakan `make resources PRODUCT=cash` untuk perubahan limit pada container aktif. Ukur peak RSS ClamAV saat reload signature dan saat restore. Sisakan headroom untuk job migrasi, backup, kernel dan page cache. Verifikasi limit efektif dengan `docker stats --no-stream` dan `docker inspect` pada tiap container. Uji beban dan persetujuan kapasitas masih diperlukan.
3. Default `BACKUP_MODE=local`: tidak perlu GPG, SFTP atau `STAGING_DIR`. Backup disimpan pada `.state/cash/backups/` (0700, arsip 0600); gunakan filesystem terenkripsi dan ruang yang cukup untuk dump, objek, arsip dan salinan verifikasi. `BACKUP_LOCAL_DIR` opsional: direktori absolut privat milik operator, parent sudah ada. Untuk mode off-site, pilih `BACKUP_MODE=offsite` dan isi tujuan SFTP `BACKUP_REMOTE=user@host:/direktori`, fingerprint publik GPG penerima di `BACKUP_RECIPIENT` dan direktori privat absolut di `STAGING_DIR`. Buat direktori SFTP terlebih dahulu. `BACKUP_SSH_CONFIG` opsional menunjuk file konfigurasi OpenSSH operator. Pin host key dari kanal tepercaya dan pakai key khusus atau agent. Pastikan direktori remote hanya dapat diakses tim pemulihan. Siapkan salinan immutable atau kontrol hapus independen pada host tujuan. Simpan private key GPG pada operator recovery terpisah, escrow konfigurasi aplikasi terutama `RATE_KEY`. Uji akses dengan identitas operator yang akan menjalankan backup.
4. Pertahankan `APP_ORIGIN=https://cash.mumix.biz.id`. Frontend hanya menerima ingress melalui network Docker `proxy` pada `cash-frontend:3000`. Port host tidak diterbitkan pada project produksi. PostgreSQL dan MinIO hanya masuk jaringan internal per project. Volume database dan objek mendapat prefiks project; signature dikelola oleh core scanner. Lingkungan dev memakai project `cash-dev`. Produksi memakai `cash`, latihan `cash-drill-*`, pemulihan `cash-restore-*`. Pisahkan seluruh secret dan budget dari produk lain.
5. Siapkan A/AAAA ke ingress yang disetujui. Validasi IPv6 bila menerbitkan AAAA. Izinkan 80/443 ke proxy untuk redirect HTTP dan ACME. Konfigurasikan proxy host NPM sesuai upstream di bawah dan validasi DNS/TLS sebelum membuka trafik. Periksa SAN sertifikat, masa berlaku, redirect dan header HSTS. Proxy wajib menimpa X-Real-IP sebelum trust proxy diaktifkan. Bila ada CDN, tetapkan daftar proxy tepercaya sebelum memilih alamat klien. Batasi akses operator ke Docker.

### Nginx Proxy Manager

Produksi Kas (`cash`) memakai network eksternal `proxy` secara tetap, seperti Landing, Resto dan Reservasi. Pastikan NPM terhubung ke network tersebut. `docker-compose.prod.yml` mendefinisikan ingress frontend; wrapper menggabungkan base, runtime, dan produksi. Drill dan restore menggunakan base dan runtime saja, sedangkan dev memakai konfigurasi dev. `.env` baru tidak memerlukan PROXY_NETWORK. Nilai lama kosong atau proxy masih diterima tanpa menimpa file; network khusus lama harus dipindahkan ke proxy secara eksplisit. Di NPM gunakan scheme http, host cash-frontend, port internal 3000, TLS dan Force SSL. Database, MinIO dan scanner tidak bergabung dengan ingress. Port loopback dipertahankan hanya untuk development, CI, drill dan restore terisolasi. `APP_PORT` tetap diterima agar konfigurasi lama tidak perlu ditulis ulang. Vhost Caddy lama yang memakai loopback host tidak berlaku untuk produksi.

### Peralihan nama project (instalasi kosong)

Perubahan ini bukan migrasi data. Project lama `mumix-cash-prod` dan volume lamanya tidak digunakan ulang. Pastikan backup terverifikasi bila ada data yang perlu dipertahankan, lalu hentikan dan hapus hanya container project lama dari checkout dan konfigurasi lamanya. Jangan menjalankan prune global atau menghapus volume produk lain. Volume lama boleh dipertahankan untuk investigasi. Jika project `cash` pernah dipakai untuk dev, pastikan resource tersebut diarsipkan atau dibersihkan secara terpisah sebelum instalasi baru. Konfigurasi produksi adalah `apps/cash/.env`; state rilis berada di `apps/cash/.state/cash/`. Jalankan generator sekali, isi budget dan konfigurasi operator. Jangan menyalin `release.json` dari project berbeda. Untuk state project cash yang sama, gunakan prosedur pemindahan berikut. Preflight menolak container project lama dan resource `cash` yang sudah ada sebelum inisialisasi pertama. Marker `deployment-started` menandai percobaan awal agar retry tidak dianggap sebagai instalasi baru. Jangan menghapus state saat deployment berjalan.

### Pemindahan konfigurasi lama

Dari root monorepo, hentikan operasi deployment/backup lain terlebih dahulu. Jika `.env` belum ada dan konfigurasi lama masih tersedia, salin tanpa merotasi secret:

```bash
test -r /var/lib/mumix-cash/cash/stack.env &&
(umask 077; set -o noclobber; cat /var/lib/mumix-cash/cash/stack.env > apps/cash/.env) &&
sed -i '/^PROXY_NETWORK=/d' apps/cash/.env &&
chmod 600 apps/cash/.env &&
make config PRODUCT=cash
```

Jangan menimpa `.env` yang sudah ada. Simpan file lama sebagai salinan privat untuk rollback checkout lama. Jangan menghapus state rilis atau volume. Bila berganti checkout, pindahkan `.env` asli secara aman; generator menolak inisialisasi baru bila state lama ditemukan.

### Pemindahan state operator lama (project yang sama)

Untuk instalasi kosong tanpa state lama, tidak ada tindakan tambahan. Jika versi sebelumnya sudah mencatat deployment, hentikan seluruh operasi deploy/update/backup/restore dan timer pada semua checkout. Simpan salinan privat state asli dan pindahkan direktori project yang sama secara utuh, bukan membuat state baru. Dari root monorepo, dengan kepemilikan direktori di tangan operator:

```bash
test -d /var/lib/mumix-cash/cash &&
test ! -e apps/cash/.state/cash &&
test ! -L apps/cash/.state/cash &&
install -d -m 700 apps/cash/.state &&
mv --no-clobber -T /var/lib/mumix-cash/cash apps/cash/.state/cash &&
chmod 700 apps/cash/.state apps/cash/.state/cash
```

Jika stack.env lama ikut dipindahkan, gunakan isinya untuk memulihkan apps/cash/.env apabila belum ada; jangan rotasi secret. Periksa `make config PRODUCT=cash`, kemudian `make status PRODUCT=cash` untuk instalasi existing. Default baru menolak state lama yang masih berisi data operasional; direktori lama kosong atau hanya memiliki lock idle tidak menghalangi fresh deployment. `CASH_STATE_ROOT` tetap tersedia untuk recovery atau penggunaan lokasi state khusus secara eksplisit, dengan struktur <root>/<project>. Jangan jalankan checkout lama dan baru dengan state/lock berbeda secara bersamaan.

### Rilis dan update

Platform CI menguji aplikasi dan image produksi dengan fixture sintetis; trigger PR/push sementara nonaktif. Browser E2E (`make test-e2e`) dan drill (`bash tests/ops/drill.sh`) hanya dijalankan pada stack lokal disposable, bukan GitHub Actions. Tidak ada paket rilis otomatis. Pada host build, `make build` menghasilkan pasangan `cash-frontend:<SHA>` dan `cash-operator:<SHA>` serta image dependency. Catat ID image yang diuji, siapkan backup terverifikasi, dan jangan deploy kandidat engine ke volume produksi lama. Simpan paket rilis sebelumnya dan backup key di lokasi terpisah.

Jalankan `make deploy` pada instalasi kosong dan `make update` dari checkout SHA tujuan saat memperbarui. Keduanya membangun image yang belum tersedia (atau gunakan `CASH_BUILD=0` untuk mewajibkan artefak terverifikasi), memakai lock nonblocking per project, memverifikasi label image, checksum SQL, urutan histori Prisma dan hasil readiness. Wrapper hanya memperbarui penunjuk rilis sesudah frontend sehat. Pada deploy project produksi cash, setelah readiness berhasil, operator diminta email dan password 15–128 karakter hanya jika belum ada admin. Jika bootstrap gagal atau dibatalkan, rilis sehat tetap tercatat; ulangi deploy atau jalankan make admin PRODUCT=cash. Update, restart, rollback, drill dan restore tidak menjalankan bootstrap otomatis. Dev memakai `npm ci && make dev`. Untuk regresi, pasang Chromium Playwright dan jalankan `make test` pada stack dev sintetis. `make security` memasang Trivy 0.76.2 terverifikasi untuk Linux x86-64, mengaudit kedua lockfile, menjalankan aturan ESLint untuk sink berbahaya dan Gitleaks, lalu memindai lima image. Exit nonzero memblokir paket.

Project produksi memakai checkout permanen; `.state/` dan `.env` asli harus dipertahankan. Jangan gunakan git clean -x. Jika mengganti checkout, hentikan operasi dan pindahkan keduanya secara aman sebelum melanjutkan. Untuk alat Compose langsung dan bootstrap admin, gunakan konteks berikut dari direktori `apps/cash`. Sesuaikan project hanya untuk drill. Pastikan shell tidak mengekspor nilai credential dengan nama yang sama dengan file operator.

```bash
project=cash
config=.env
if [[ "$project" != cash ]]; then
  config=${CASH_STATE_ROOT:-.state}/$project/stack.env
fi
rev=$(git rev-parse HEAD)
export APP_IMAGE=cash-frontend:$rev OPERATOR_IMAGE=cash-operator:$rev
overlay=()
if [[ "$project" == cash ]]; then
  overlay=(-f docker-compose.prod.yml)
fi
dc() { COMPOSE_PROJECT_NAME="$project" docker compose -p "$project" --env-file "$config" -f docker-compose.yml -f docker-compose.runtime.yml "${overlay[@]}" "$@"; }
read -rs -p 'Password awal admin: ' password
printf '%s' "$password" | dc run --rm -T --no-deps migrate node_modules/.bin/tsx scripts/admin.ts bootstrap "$ADMIN_EMAIL"
unset password
```

Bootstrap otomatis saat deploy produksi apabila belum ada admin. `make admin PRODUCT=cash` tetap tersedia untuk menyelesaikan bootstrap manual dan melewati akun existing. Untuk otomasi noninteraktif, sediakan ADMIN_EMAIL dan ADMIN_PASSWORD melalui environment privat, bukan argumen command line atau .env produksi. Reset admin memakai `reset-password` (alias `reset`) melalui operator, password via stdin; CLI tidak menerbitkan token sekali pakai. Jangan merekam sesi perintah tersebut. Simpan `.env` produksi di secret store operator. Untuk rotasi, jadwalkan maintenance, ambil backup dan koordinasikan perubahan password role PostgreSQL dengan file konfigurasi. Init DB hanya membuat role pada volume kosong. Rotasi root MinIO dan user aplikasi melalui prosedur MinIO, cabut identitas lama, lakukan update dan uji akses. Rotasi `RATE_KEY` memengaruhi rate limit. Kode unggah historis tidak lagi dapat digunakan.

### Migrasi, kegagalan dan rollback

Semua migrasi yang disetujui memiliki checksum tertinjau di `infra/migrations.sha256`. PR migration baru harus menyertakan pengujian upgrade pada salinan, dampak lock/waktu, kompatibilitas reader dan writer, serta rencana perbaikan maju. Hanya migrasi nondestruktif yang sudah ditinjau boleh masuk daftar otomatis. Perubahan penghapusan atau penulisan ulang data memerlukan prosedur maintenance manual terpisah. Jangan mengubah SQL yang sudah diterapkan. Migrasi pembatalan tagihan menambah kolom nullable, constraint, trigger dan kalkulasi laporan. Ukur waktu validasi constraint pada salinan data sebelum maintenance.

Untuk rilis yang sudah memiliki catatan sehat, preflight memeriksa volume database dan objek sebelum Compose dapat membuatnya. Penggantian image DB/storage atau perubahan schema memerlukan backup dari service lama. Bila container lama dibutuhkan, jalankan dari checkout terakhir dengan volume aslinya dan ulangi update.

Konfigurasi lama tanpa `BACKUP_MODE` memakai lokal jika parameter off-site kosong; bila salah satu parameter off-site sudah diisi, tetap gunakan mode off-site (tidak ada fallback diam-diam).

Saat histori bukan prefix yang dikenal atau ada migrasi gagal, hentikan rollout. Untuk upgrade berisi data, alat menghentikan frontend, membuat backup lokal terverifikasi atau backup terenkripsi melalui SFTP sesuai mode, menerapkan Prisma dengan role migrator dan memeriksa histori. Hentikan juga job penulis eksternal atau sesi DBA sebelum backup. Saat upgrade gagal, jaga maintenance, periksa histori, log dan snapshot. Jalankan ulang hanya setelah penyebab teratasi. Gunakan `prisma migrate resolve` hanya sesudah DBA membuktikan status transaksi dan menyetujui perbaikan. Dilarang reset, down dengan penghapusan volume, atau prune global.

`make rollback` menjalankan image sehat terdahulu sesudah membandingkan ID image dan seluruh histori schema. Pada percobaan deploy gagal dengan image baru, alat memilih rilis sehat terakhir. Perubahan schema memblokir rollback biner ke versi dengan histori berbeda, termasuk migrasi aditif. Periksa juga perubahan makna data, konfigurasi dan kompatibilitas API sebelum memberi instruksi rollback. Jika terhalang, terbitkan perbaikan maju atau lakukan restore terisolasi dan rekonsiliasi seluruh posting sesudah snapshot sebelum keputusan cutover.

Migrasi `202611290002_invoice_membership` mengganti keunikan tagihan dengan indeks yang berlaku untuk baris non-void. Migrasi membatalkan tagihan lama yang belum lunas dan jatuh tempo di luar masa keanggotaan, mencabut kode unggahnya, serta mencatat kejadian `INVOICE_MEMBERSHIP_CORRECTION` per tagihan. Verifikasi kejadian ini di Aktivitas setelah upgrade. Jalankan migrasi tanpa writer lama karena perintah pembuatan tagihan versi lama masih bergantung pada constraint sebelumnya. Gunakan prosedur perbaikan maju atau restore terisolasi jika upgrade perlu dipulihkan.

### Backup dan pemulihan

`make backup` mengambil lock yang sama dengan deploy. Aplikasi berhenti sementara untuk mendapatkan snapshot DB dan bucket yang konsisten. Alat membuat dump PostgreSQL custom dengan owner/ACL, mengambil seluruh objek melalui API privat, memeriksa digest objek yang direferensikan receipt/proof dan konsistensi payment. Manifest mencakup histori migrasi dan fingerprint saldo per tenant. Mode lokal mengarsipkan komponen ke TAR privat, memeriksa ulang manifest dan digest setiap komponen, lalu mempublikasikan arsip atomik dengan SHA-256 pada nama file. Arsip lokal tidak dienkripsi oleh aplikasi; gunakan filesystem terenkripsi. Mode off-site mengenkripsi menggunakan public key GPG sebelum transfer SFTP; file remote sementara dipublikasikan setelah unduhan balik cocok byte demi byte. Mode lokal tidak melindungi dari kehilangan VPS; backup off-site tetap direkomendasikan. Tidak ada penghapusan otomatis; operator wajib memantau ruang dan mengelola retensi. Status sukses menyimpan nama arsip di `last-backup.json`. Jika upload gagal, cek ruang, host key, izin SFTP, fingerprint dan log. Verifikasi aplikasi kembali siap. Pada kegagalan backup pra-migrasi, frontend lama yang sebelumnya berjalan dicoba dinyalakan kembali; update tetap gagal dan migrasi tidak dijalankan. Periksa status dan kesiapan layanan.

Jadwalkan `make backup` lewat timer host setelah RPO disetujui. Rekam waktu mulai, downtime, byte, waktu upload dan usia backup terakhir. Retensi, versioning/immutability dan penghapusan diatur pada storage tujuan setelah persetujuan. Backup tidak mengarsipkan password role, private key GPG, sertifikat TLS atau secret host. Simpan dan uji pemulihannya melalui escrow terpisah.

1. Ambil nama arsip sukses (memuat SHA-256 TAR lokal atau ciphertext GPG) dari catatan backup tepercaya. Untuk TAR lokal, default sumber adalah `.state/cash/backups/`; jika sumber berbeda, isi `BACKUP_LOCAL_DIR` di konfigurasi project restore. Untuk GPG, gunakan konfigurasi SFTP/staging dan private key recovery. Pilih SHA yang cocok dengan histori. Siapkan host recovery terenkripsi, project baru bernama `cash-restore-<id>`, port loopback tersendiri dan state privat baru melalui generator. Pakai nama bucket yang sama, isi budget, SFTP, staging dan origin lokal. Sediakan private key recovery hanya pada host pemulihan tepercaya. Pisahkan latihan sintetis dari data asli.
2. Jalankan `CASH_PROJECT=cash-restore-<id> ARCHIVE=<nama.gpg> make restore`. Alat menolak project yang sudah memiliki container atau volume. Restore hanya menjalankan PostgreSQL dan MinIO, merekonstruksi role/policy, memulihkan database dalam satu transaksi dan membaca ulang isi bucket dari S3. Verifikasi histori, checksum tiap objek, referensi file, fingerprint ledger, alokasi/invoice/payment/reversal. Kegagalan meninggalkan target terisolasi untuk investigasi. Ulangi pada nama project baru.
3. Untuk validasi aplikasi pada salinan sintetis gunakan `CASH_PROJECT=<project-restore> make deploy`, `make status` dengan project sama, lalu cek login fixture, laporan tenant, unduhan bukti dan penolakan akses lintas kas. Untuk recovery nyata pulihkan `RATE_KEY` dari escrow, batasi jaringan, cek otorisasi dan nilai kas bersama bendahara. Catat selisih waktu snapshot sampai insiden dan waktu sampai layanan sehat. Rekonsiliasi dengan posting sesudah snapshot sebelum persetujuan pemilik.
4. Untuk cutover yang disetujui, hentikan writer lama, arahkan origin project pemulihan ke domain produksi, deploy rilis kompatibel lalu ubah upstream proxy ke port loopback pemulihan. Pertahankan volume lama untuk investigasi. Uji TLS, readiness dan transaksi yang diizinkan. Catat project aktif agar timer, backup dan pembaruan berikutnya menunjuk state yang benar.

### Monitoring dan kejadian

`make status` menampilkan service, hasil readiness dan ringkasan JSON lima menit berisi jumlah request API, 5xx, 403/429, login gagal, ruang state dan umur backup terverifikasi. `make logs` mengikuti log frontend. Setiap request API terbungkus memiliki ID acak, method, status dan durasi. Log tidak memuat path, query, email, body, credential atau nominal. Docker merotasi log service. Audit tenant tetap di database.

Monitor eksternal dapat memanggil `/api/health/live` dan `/api/health/ready`. Readiness 503 memerlukan pemeriksaan tiga role DB, schema reporting, MinIO dan ClamAV PING. Periksa `dc ps`, `dc logs --tail 100 <service>`, `docker stats --no-stream`, kapasitas filesystem Docker/backup dengan `df -h` dan inode dengan `df -i`. Atur penerima alert untuk HTTP 503, lonjakan login gagal/5xx, CPU/RSS dan disk, kegagalan timer, umur backup melebihi RPO serta TLS mendekati kedaluwarsa. Ambang dan on-call ditetapkan setelah ukur beban. Bila invariant finansial rusak, hentikan mutasi, simpan bukti, minta DBA dan bendahara memeriksa transaksi serta reversal pada salinan. Jangan mengedit ledger untuk menutup selisih.

Readiness memeriksa akses runtime S3 menggunakan objek khusus `_health/ready` (conditional PUT + GET); policy storage-init membatasi akses marker itu saja di luar prefix bukti. Migrasi receipt recovery hanya memungkinkan penggantian reservasi belum final dengan ID baru; lampiran final immutable. Objek lama yang mungkin terunggah sebelum penggantian tetap privat dan dipertahankan pada backup untuk investigasi. Jangan hapus otomatis tanpa inventaris referensi dan periode retensi yang disetujui. Perubahan schema membutuhkan backup terverifikasi sebelum upgrade data lama.

Pengiriman bukti hanya mandiri: upgrade mempertahankan bukti, token historis dan keputusan verifikasi, mencabut izin penerbitan token serta eksekusi fungsi unggah token oleh role publik. Portal yang sudah mengizinkan pengiriman mandiri tetap aktif; portal yang hanya mengizinkan token harus mengaktifkan **Pengiriman bukti pembayaran mandiri** pada Transparansi. Reservasi lama yang belum final dapat menahan pengiriman tagihan yang sama sampai batas 24 jam. Verifikasi migrasi pada salinan data, termasuk bukti lama yang masih menunggu keputusan. Untuk rollback gunakan perbaikan maju atau restore terisolasi yang terverifikasi; jangan jalankan binary lama terhadap skema yang sudah menutup izin token.

## Testing dan verification

Dari `apps/cash`, jalankan `npm ci` dan `make test`. Makefile menjalankan migration fixture, tes operator Python, lint, typecheck, unit, integration, security, build dan Playwright E2E. Fixture harus sintetis dengan PostgreSQL nyata, storage dan scanner yang representatif. Mock hanya untuk unit atau external adapter yang jelas. Hasil eksekusi dibuktikan per revisi; daftar gate berikut adalah persyaratan, bukan status kelulusan.

| Gate | Cakupan |
|---|---|
| lint/typecheck | strict TS, lint, no ignored security failures |
| unit | money, periods/timezone, slug, policy, ledger calculation, entitlement |
| integration | migrations, PostgreSQL constraints/RLS, transactions, idempotency, storage ACL |
| E2E | admin create/activate/reset/suspend, customer cashflow/member/iuran/pay/reverse/report/publish, public view/proof |
| concurrency | same/different idempotency key, duplicate settlement, concurrent approve/reverse, slug race, expiry/write race |
| security | ASVS matrix, auth/CSRF/XSS/IDOR, files, cache, SAST/SCA/secret/image scan |
| operations | clean install, update from previous migration, health, backup + isolated restore, compatible rollback, smoke |

### Required negative cases
- Anonymous access admin/customer; CUSTOMER access ADMIN; ADMIN access private ledger/export/file; role unknown fails closed.
- Tenant A reads/updates/deletes/uploads/exports B object by UUID/slug/body/query, forged tenant, composite FK mismatch; all denied for private data. Public A can read B public DTO only if enabled.
- RLS direct SQL using real runtime roles, no context, wrong context, pooled reuse, owner/bypass absence; admin/public role grants verified, no unrestricted table read.
- Expired blocks writes and public, suspended revokes sessions, renewal restores entitlement as specified; no trust browser time; race at expiration.
- Invalid/reserved/encoded slug, case variants, concurrent collision, published change/reassignment blocked, draft/unpublished/expired inaccessible.
- Session replay after revoke/reset, invalid CSRF, login abuse, XSS in descriptions, SQL injection filters, CORS, generic errors, no PII in logs or response.
- Public proof token invalid/expired/wrong tenant, oversized/forged MIME/quarantine/unscanned upload, signed URL unauthorized, no storage public access, proof cannot directly post ledger.
- Double pay / two concurrent approvals / same key diff body / duplicate reversal, rejected proof no income, injected failure after payment insert rolls back payment+allocation+ledger+audit.
- Integer precision, negative/decimal/overflow reject, zero-payment period, rate change snapshot, membership dates, multi-period payment receipt date, reversal reopens invoice, balance reconciliation, month boundary Asia/Jakarta.
- Public DTO default excludes PII/private notes, files/audit/token; privacy toggle and expiry immediately honored; report/public cache no cross tenant.
- UI responsive/keyboard/empty/error/loading; filtered PDF/CSV consistency; CSV formula injection escaped for text fields.

### CI and evidence
Use locked dependencies and isolated ephemeral services; never production credentials. Run tests in PR and protect main before production. No skipping failing tests, no blanket suppression. Document commands, versions, exit status, test counts, logs/artifacts sanitized, and failure reasons. Manual visual review screenshots for mobile/desktop and deploy smoke; ASVS review independent of code author where possible. Restore drill compare ledger sums, object availability and sample tenancy. If environment lacks Docker/browser/source access, mark gate NOT RUN, provide exact reproduction, do not claim pass or launch. Review release against acceptance criteria.

- Regresi hardening: kehilangan respons setelah commit DIRECT lalu reload/retry, scope tab lama lintas akun, CSRF mismatch, logout sesi invalid, rentang laporan dipotong ke hari ini, penggantian reservasi lampiran belum final, storage readiness dengan kredensial runtime, pencarian privat tanpa q di URL. Uji tanggal efektif masa depan tetap terjadwal sesuai cutoff; bukan perubahan aturan posting.

- Form mutasi memiliki fallback POST agar input privat tidak masuk query URL bila JavaScript belum aktif; endpoint tetap wajib JSON/CSRF. Drill menguji permission storage dicabut saat MinIO hidup (503), lalu dikembalikan (200).
- Navigasi sesi aktif: `/login` dan `/login?area=admin` memvalidasi konteks masing-masing di server; refresh/tab baru, logout, reset/revoke, cookie palsu, idle 30 menit dan expiry absolut 12 jam tidak membuka akses yang tidak sah.

- Uji penolakan penyimpanan dari tab visibilitas yang kedaluwarsa dan pastikan data yang disembunyikan tetap privat. Uji tanggal pertama nonaktif, jadwal bergabung kembali, pembatalan undangan, reversal tagihan di luar masa keanggotaan, serta penerbitan ulang dengan tarif terbaru dan dua permintaan bersamaan. Verifikasi migrasi pada data lama untuk memastikan tagihan lunas dan alokasinya tetap tercatat.

- Regresi Cash: `tests/integration/functional-parity.test.ts`, `tests/integration/payments.test.ts`, `tests/e2e/self-service.spec.ts` dan `tests/e2e/phase-4.spec.ts` mencakup opt-in, bukti mandiri beberapa tagihan, bulk payment, booking, visibilitas keterangan transaksi, kuitansi serta penolakan kode unggah lama dan penghormatan opt-in portal yang sudah ada. Jalankan gate Cash dan verifikasi migrasi additive terhadap database kosong dan database versi sebelumnya. Daftar ini bukan bukti lulus.

## Acceptance criteria — release gate

Use this checklist as release gate, each ID linked to actual tests/PR evidence. All MUST pass or explicitly remain blocked; security/financial critical gaps cannot be waived as production-ready.

| ID | Verifiable requirement |
|---|---|
| AC-01 | ADMIN creates CUSTOMER+tenant, no self-signup/reseller, exactly two account roles; reset/suspend revoke sessions |
| AC-02 | Manual subscription activation, renewal, expiry/suspend semantics; admin cannot change private ledger; no invented pricing |
| AC-03 | Tenant/object/role guards + real PostgreSQL RLS runtime tests; unauthorized cross-tenant reads and writes denied |
| AC-04 | /member/[slug] only, slug syntax/reserved/unique/locked/no reuse enforced incl concurrent collision; no root catch-all |
| AC-05 | Customer records positive exact IDR income/expense/opening; balances reconcile and immutable posted ledger reversal |
| AC-06 | Generic member lifecycle and configurable iuran, tagihan based on schedule, rate snapshot; unpaid period without payments visible |
| AC-07 | Manual, bulk and multi-period full payments; booking does not post cash, allocation totals correct, received date distinct from period, atomic ledger+audit |
| AC-08 | Opt-in self-service only, retired token upload denied, multi-invoice same-member reservation and private scanned storage, pending/approve/reject, concurrency/idempotency; reject no ledger |
| AC-09 | Payment reversal reopens eligible invoices and offsets ledger once; duplicate/retry/failure no financial corruption |
| AC-10 | Public DTO restrictive default, member details/receipt explicit opt-in, no private files/audit, preview matches public, expiry/suspension hides portal |
| AC-11 | Dashboard/report totals consistent, PDF + CSV filtered authorized export, formula injection prevention |
| AC-12 | Append-only audit, admin metadata audit separated; sensitive logs redacted |
| AC-13 | Auth/session/CSRF/CSP/rate limit/secure upload and ASVS matrix evidence; no unresolved high/critical security findings |
| AC-14 | Mobile+desktop flows visually verified; accessible states, clear Indonesian copy, no invented feature/pricing |
| AC-15 | Reproducible setup with pinned deps, DB migrations empty/upgrade, no production seed secrets, CI gates green |
| AC-16 | Docker Compose VPS deployment smoke, private DB/storage, isolated volumes, no destructive global prune, update/rollback documented/tested |
| AC-17 | Verified pre-migration local or encrypted off-host backup and tested isolated restore including DB/storage, reconciliation; off-host recommended, RPO/RTO approved |
| AC-18 | Owner decisions (bagian Proses bisnis) resolved before relevant production release; privacy notice/retention and MFA decision documented |
| AC-19 | No actual Amarta data/assets/secrets copied; migration-reference mapping and attribution/license review recorded |
| AC-20 | README updated with actual commands and known limits, no claims of unrun tests, independent review before launch |

### Verification evidence
PR summary includes applicable IDs, changed files, migration/rollback, actual verification results, blockers and decisions. No merge/deploy without explicit approval.

### Definition of done
Code + migrations + tests + documentation reviewed; no placeholders on critical paths; all acceptance IDs backed by reproducible evidence, no unresolved critical security or integrity defects; owner review and operational recovery proven. This is a release contract, not a certification or a claim of passing tests.

## Atribusi dan batas penggunaan referensi

Referensi konsep Kas Amarta: https://github.com/MuhammadMuhidin/kas-amarta-blok-e/tree/97d14bc09e8a0ed10748dc01bfeccc751e98ec84

Cash menggunakan kontrak bisnis, skema dan modulnya sendiri. Jangan membawa data warga, aset, logo, credential, konfigurasi, atau source eksternal tanpa review hak penggunaan. Gunakan fixture sintetis. Pertahankan atribusi dan bukti review lisensi untuk setiap adaptasi. Pemetaan konsep dan inspeksi sumber terdokumentasi pada [revisi historis](https://github.com/MuhammadMuhidin/mumix-platform/blob/9d1aaa603ebd12165e6b038c41374710428f7012/apps/cash/docs/migration-reference.md); bukan spesifikasi implementasi saat ini.

Sumber implementasi: `src/modules/finance`, `src/modules/auth`, `src/modules/transparency`, `src/modules/report`, `src/modules/audit`, `prisma/schema.prisma` dan migration SQL. Baca [proses bisnis](#proses-bisnis-dan-batas-produk), [desain data](#desain-data-db) dan [keamanan](#security-baseline-sec) untuk invariant.

Pemulihan kata sandi memakai modul kanonis `packages/shared-smtp/recovery.mjs`. Pembatasan permintaan dan validasi awal mendahului Argon2. Setelah hashing di luar transaksi, server mengunci ulang akun dan memeriksa identitas, status pengaturan, hash lama dan token sebelum mengganti kata sandi serta mencabut sesi secara atomik.
