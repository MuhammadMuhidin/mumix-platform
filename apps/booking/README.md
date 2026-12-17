# MUMIX Reservasi

Identitas publik: MUMIX Reservasi. ID teknis `booking`, URL, database, Compose dan state existing tetap dipertahankan.

SaaS reservasi jasa/fasilitas: satu tenant, cabang, slug dan langganan; `booking.mumix.biz.id/<slug>`. Modular monolith Next.js/Node 24, PostgreSQL, MinIO privat dan ClamAV; database, cookie, credential, storage dan Compose terisolasi. Kode, migrasi dan tes adalah sumber implementasi; kontrak berikut merupakan kriteria penerimaan, bukan klaim seluruhnya telah lulus.

## Alur dan kontrak bisnis

- Pengunjung tanpa akun memilih ketersediaan → isi nama/WA, setujui ketentuan terbaru → bayar bila perlu → check-in → selesai. Checkbox publik membuka dialog; Setuju mencentang persetujuan. Form internal memakai checkbox dan tautan ketentuan terpisah. Server wajib memvalidasi consent dan quoteHash; snapshot menyimpan termsAccepted. Admin platform, pemilik, staf opsional, pengunjung adalah empat kelas akses; tanpa impersonation.
- Satu reservasi = satu layanan/periode/siklus transaksi (paket sebagai layanan, tanpa cart). Layanan gratis atau bayar di tempat (konfirmasi otomatis default/manual), DP persentase atau lunas di muka untuk konfigurasi baru (DP nominal hanya kompatibilitas lama). Untuk pembayaran awal, verifikasi bukti sesuai tagihan sekaligus mengonfirmasi. MUMIX tidak memegang dana; operator memeriksa dana nyata.
- Hold atomik dengan deadline terpusat; bukti tepat waktu menahan slot sampai keputusan atau awal jadwal. Flow v2 yang belum dikonfirmasi saat jadwal mulai menjadi expired; bukti pending tetap dapat ditinjau, dana yang diterima untuk jadwal tertutup menimbulkan kewajiban refund tanpa membuka slot. Snapshot/flow lama tetap dihormati.
- Layanan baru/diubah: satu kelompok fasilitas eksklusif, satu fasilitas dipilih manual, satu unit per reservasi. Konfigurasi lama dengan pilihan otomatis, multi-resource atau sesi bersama tetap terbaca dan dapat digunakan sesuai kode kompatibilitas; konversi eksplisit dengan pemeriksaan reservasi/sesi aktif. Penyelesaian seluruh jalur legacy belum diverifikasi.
- Durasi tetap per layanan baru, buffer sebelum/sesudah; jam mingguan, lead time min/max terpusat, bukan shift independen. Waktu UTC, timezone IANA tenant, interval [start,end) termasuk buffer; perubahan konfigurasi/jam lintas hari menjaga reservasi aktif.
- Harga all-in rupiah integer, tetap per sesi untuk konfigurasi baru, tanpa tarif waktu/peserta. Perhitungan historis mengikuti aturan lama; rounding half-up, konfigurasi ambigu ditolak. Server menghitung total sebelum DP; snapshot tarif, peserta, kebijakan dan instruksi pembayaran.
- Nama dan WhatsApp wajib; reservasi publik/manual tidak mengumpulkan data tambahan. Engine menyimpan answers dan snapshot fields kosong untuk reservasi baru; schema field lama (teks/angka/pilihan, wajib/opsional) dipertahankan untuk kompatibilitas histori, bukan fitur input baru. Hindari data sensitif. Nomor WA dinormalisasi untuk CRM tenant, bukan kredensial; agregat pembayaran hanya pemilik.
- Tautan status privat acak berentropi tinggi untuk satu reservasi; tanpa pencarian publik/login pengunjung, polling otomatis, tanpa notifikasi WA/manual wa.me/API; operator dapat menyalin tautan/QR saat reservasi manual. QR check-in terpisah, tanpa PII, idempoten dan tetap perlu login operator.
- Publik/manual memakai engine, harga, lock, validasi yang sama; catat sumber/operator. Blok global/resource beralasan oleh pemilik, berlaku keduanya, tidak boleh bentrok booking aktif.
- Pengunjung dapat membatalkan belum bayar tanpa bukti pending; pending memerlukan persetujuan; sudah bayar hanya operator; alasan dan histori, tidak untuk selesai. Refund nol/sebagian/penuh dengan satu aturan untuk layanan baru, sesuai snapshot; dana dikembalikan di luar sistem, operator menandai sesudah dana keluar, tanpa kewajiban rekening tujuan/bukti baru. Histori lama kompatibel. Refund tidak melebihi dana terverifikasi dikurangi refund dibayar/dijanjikan.
- Perubahan jadwal baru hanya melalui operator: izin, cutoff, jumlah dan persetujuan manual; bukan untuk terminal. Pengajuan publik lama mengikuti snapshot asli. Pembatalan, refund dan perubahan jadwal dikelola pemilik melalui menu Usaha. Layanan standar mengikuti kebijakan usaha; nilai yang berlaku disalin ke snapshot saat pemesanan. Perubahan kebijakan tidak menulis ulang snapshot reservasi existing atau konfigurasi layanan legacy yang belum dikonversi. Default pembatalan/refund/perubahan jadwal nonaktif sampai pemilik mengaturnya. Slot lama tetap sampai semua prasyarat terpenuhi, hold baru berdurasi terbatas; gagal/expired hanya melepas hold baru. Harga server, snapshot awal dan histori utuh. Selisih positif lunas di muka diverifikasi sebelum swap; DP/bayar di tempat flow v2 menambah sisa tagihan. Selisih negatif mengikuti kebijakan refund awal; ledger berubah saat dana keluar; aturan lama tetap berlaku.
- Pembayaran: rekening/QRIS statis terpusat, cash operator, metode aktif/nonaktif. Bukti diterima/ditolak sesuai tagihan, alasan penolakan wajib, dua retry booking baru dengan durasi hold usaha, histori utuh. Transfer ganda/salah nominal/sengketa diselesaikan pengelola di luar sistem, tanpa penerimaan tambahan baru; histori/retry idempoten lama tetap terbaca. Pelunasan DP di tempat oleh operator (tunai/transfer/QRIS), tanpa unggahan pelunasan pengunjung.
- Check-in manual/QR opsional, waktu divalidasi server; untuk layanan baru lunas sebelum check-in, gratis pengecualian; ketentuan lama mengikuti snapshot. Toleransi terlambat terpusat dibatasi akhir jadwal, tidak memperpanjang layanan; no-show manual setelah toleransi atau otomatis setelah akhir jika tanpa check-in/konflik pembayaran atau perubahan. No-show terminal, refund umum/snapshot khusus lama, tanpa tagihan baru, lepas sisa slot. Selesai otomatis untuk konfigurasi baru (atau jika snapshot lama mengizinkan), telah check-in dan lunas/gratis; refund pending tidak menghalangi selesai. Audit operator/sistem; terminal tidak dihidupkan kembali, tanpa extension. Durasi kehadiran dari check-in hingga selesai/sekarang, dibatasi jadwal, bukan sensor fasilitas.
- Staf: operasi, verifikasi, cancel, reschedule, check-in, selesai, refund, laporan operasional; pemilik juga konfigurasi, staf, langganan, laporan pembayaran. Enforcement server/ekspor. Kalender hari/minggu/bulan, daftar, filter layanan/resource/status, pencarian, polling, detail, manual dari slot; tanpa drag-drop reschedule; responsif. Antrean konfirmasi/kedatangan/pengecualian, filter pembayaran.
- Paket: fitur sama, admin menetapkan nama/deskripsi/harga/durasi tanpa fallback; harga normal opsional > harga jual; maksimal satu aktif unggulan; aktivasi/perpanjangan manual memakai harga jual dan snapshot. Profil usaha logo/cover/aksen/deskripsi/alamat/maps/kontak/foto layanan, satu desain responsif dan branding MUMIX, tanpa HTML/CSS/JS kustom.
- Slug pemilik, unik, reserved words, ASCII lowercase/digit/hyphen; permanen setelah publish, expiry tidak melepas. Draft, preview setara publik, publish manual saat konfigurasi siap dan aktif. Pause publik tidak mencegah manual aktif; histori/status tetap.
- Prioritas: blocked menutup seluruh akses termasuk status dan mencabut sesi; limited/expiry menolak booking baru, reschedule, konfigurasi tetapi mengizinkan histori/status privat, verifikasi, check-in, pelunasan, selesai, cancel/refund existing; pause hanya pengajuan publik. Suspensi admin beralasan/audit, independen dari langganan, tidak otomatis cancel.
- Master tanpa histori boleh hard delete; dengan histori hanya nonaktif; layanan/resource dengan reservasi aktif tidak boleh dinonaktifkan, sesi staf dicabut saat nonaktif. Admin platform hanya akun, paket, langganan, status publikasi, metrik agregat/health; tanpa reservasi, pengunjung, rekening, bukti, keuangan atau impersonation. Akses infrastruktur terpisah dan diaudit.
- PDF reservasi setelah confirm, kuitansi DP/pelunasan/refund setelah verifikasi, privat; dashboard/PDF/XLSX dengan filter waktu/layanan/resource/status/pembayaran. Laporan pembayaran hanya dana diterima/dikembalikan dan sisa tagihan aktif, bukan akuntansi.
- Tidak ada transfer refund otomatis. Di luar scope: marketplace, multi-cabang, payment gateway, WA API/notifikasi WA manual, membership, voucher/diskon, rating/review, thermal, tema/custom roles, cart, extension, akuntansi lengkap.

## Arsitektur dan keamanan

- PostgreSQL otoritatif; SQL berversi `db/migrations`, checksum migrasi aktual diverifikasi; migrator terpisah, runtime tidak memiliki schema. State policy `src/domain/state.mjs`. Semua mutasi tenant yang bersaing (master, sesi, blok, expiry, bukti, cancel, reschedule) mengunci baris tenant FOR UPDATE di awal transaksi, baca ulang otorisasi/record, tanpa IO eksternal dalam transaksi; expire unpaid hold sebelum menghitung kapasitas. Serialisasi konservatif, bukan klaim throughput.
- Seluruh query tenant, media, token, QR, ekspor dan mutasi dibatasi server dari sesi/slug/token; composite tenant FK bukan pengganti otorisasi atau kapasitas transaksional. Admin tidak punya konteks tenant. RLS defense-in-depth untuk tabel bisnis tersedia pada migrasi 0017; verifikasi grant runtime dan batasan control-plane di bagian Isolasi database bisnis.
- Booking dikunci di bawah tenant lock; status booking, pembayaran, refund, reschedule terpisah (UI mengelompokkan status menunggu); ledger/audit append-only, idempotency key per tenant/aksi dan fingerprint, saldo dihitung transaksional. Upload bukan dana.
- Sweep Node saat startup dan 60 detik setelah sweep sebelumnya, tanpa container baru; pantau `booking_reconcile_success`. Kebijakan waktu di `src/domain/lifecycle-clock.mjs`.
- Token status/check-in terpisah, HMAC/hash, plaintext hanya saat penerbitan, tanpa log/referer eksternal/data publik. Jangan rotasi BOOKING_TOKEN_SECRET tanpa migrasi token. Origin check, batas JSON/image/upload/retry/pagination/rate/horizon (bukan tier paket), private upload scan/re-encode; hanya akses setelah bersih. Proxy wajib overwrite X-Real-IP sebelum TRUST_PROXY_IP; jika tidak, limit konservatif bersama. Redaksi token URL/nonaktifkan access log ingress.
- Admin mendaftarkan pemilik dengan email. Tautan pengaturan berlaku 24 jam. Tautan reset dari `/login` berlaku 30 menit dan tersedia untuk pemilik berstatus Normal atau Terbatas ketika akun masih aktif, termasuk saat langganan kedaluwarsa. Kata sandi baru dan pencabutan sesi akun pemilik yang terkait tercatat dalam satu transaksi. Admin masuk melalui `/login?area=admin`. Pelanggan masuk melalui `/login`. Staf dan pelanggan mengikuti [siklus akun dan implikasi migrasi](../../README.md#siklus-kata-sandi-akun).
- Sesi PostgreSQL hash, cookie host-only HttpOnly, SameSite=Strict, Secure, durasi absolut 12 jam. Home/login validasi server; sesi valid ke dashboard, invalid/expired/revoked/blocked tidak berhak akses; logout cabut sesi.

## Operasi

Compose booking produksi: booking-frontend/postgres/minio, provisioner storage-init/migrate; ClamAV melalui `shared-scanner` (development/CI memakai shared-dev terisolasi); COMPOSE_PROJECT_NAME mengisolasi stack disposable, run --rm memakai nama sementara; nama baru ditujukan untuk instalasi bersih. NPM network proxy → booking-frontend:3000, origin https://booking.mumix.biz.id, tanpa port host produksi. `APP_PORT` tetap diterima untuk kompatibilitas konfigurasi; port loopback 3150 hanya untuk development/CI. Readiness operator diperiksa dari dalam frontend. Jangan expose DB/MinIO/scanner/token log.

Dari root (Python 3, Git, Make, Compose v2; Node host tidak diperlukan):
```sh
make config PRODUCT=booking
make deploy PRODUCT=booking
make status PRODUCT=booking
make verify PRODUCT=booking
git pull --ff-only
make update PRODUCT=booking
make verify PRODUCT=booking
```
`apps/booking/.env` 0600; FRONTEND/POSTGRES/MINIO _CPUS/_MEMORY (budget scanner di root platform), `make resources PRODUCT=booking`; legacy .state/booking/stack.env diterima jika .env belum ada, pindahkan asli jangan ganti secret. WHATSAPP_NUMBER=628... tanpa +; jika kosong tombol paket nonaktif. Ulangi config setelah pengisian. Operator memakai MIGRATION_DATABASE_URL. Frontend memakai CONTROL_DATABASE_URL, TENANT_DATABASE_URL, PUBLIC_DATABASE_URL, APP_ORIGIN, BOOKING_TOKEN_SECRET unik stabil, S3_ENDPOINT/S3_BUCKET/S3_ACCESS_KEY/S3_SECRET_KEY, CLAMAV_HOST.

Operator build, checksum, migrasi, bootstrap admin via stdin jika belum ada, readiness lalu release; data/secret existing tidak direset. `make admin PRODUCT=booking` bootstrap saja. Reset admin aktif: `make reset-password PRODUCT=booking` sesuai [runbook pemulihan admin](../../infra/README.md#pemulihan-admin).

**Akun → Kata sandi pelanggan** menampilkan email tujuan dan status pengiriman terakhir serta tindakan pengiriman ulang yang sesuai. Verifikasi alamat bersama pelanggan sebelum menetapkan email pada akun dengan nama pengguna lama. Akun yang sama memakai email baru pada login berikutnya. Sesi lama dicabut ketika email ditetapkan. Lihat [konfigurasi SMTP dan verifikasi](../../infra/README.md).

Update biasa tanpa approval/verification.json. Schema berubah: operator otomatis membuat dan memverifikasi backup database sebelum migrasi; kegagalan menghentikan rollout. Jalankan `make update PRODUCT=booking`; latihan restore terisolasi tetap diperlukan. Jangan ubah migrasi lama. Pending hanya retry revisi sama/descendant dengan aksi dan manifest identik; periksa logs/status bila gagal, jangan hapus pending.json/volume. Restart/rollback ditolak saat pending; rollback hanya dengan checksum schema dan identitas image cocok (`make rollback PRODUCT=booking`). VERIFY_PUBLIC=1 setelah HTTPS aktif.

## Pengujian dan batas rilis

Di `apps/booking`, dengan Node 24, Docker, akses registry dan browser. Gunakan database dan stack disposable, bukan produksi, untuk seluruh perintah migrasi dan pengujian:
```sh
npm ci
npm run lint
npm test
npm run build
npm run db:migrate
npm run test:integration
npm run test:e2e
bash infra/verify-release.sh

# Typecheck JavaScript terpisah (setelah npm ci)
npm run typecheck
```
Migrasi/integrasi/E2E hanya DB/stack disposable; bootstrap lokal `npm run admin -- username` via stdin. Gate rutin membuat stack acak, menjalankan install/lint/typecheck/unit/build, operator test, migrasi, integrasi runtime-role, readiness, audit/scan; Full CI WSL menjalankan Playwright pada stack disposable; verification.json mencatat browser passed/not_run sebagai bukti otomatis, bukan syarat deploy. Uji transaksi konkuren independen, expiry-vs-proof, cancel-vs-verify, reschedule-vs-book, refund ganda, tenant A/B, role, expiry/limited/blocked, buffer/tarif lintas hari, kapasitas, QR ulang, dokumen/ekspor privat, scanner/payment failure, restart/recovery, backup+restore DB/object/secret, kamera, UX dan load. Asset race bisa meninggalkan object orphan; cocokkan inventaris DB/storage, cleanup konservatif setelah backup, jangan hapus saat outcome transaksi tidak pasti. Review grant, isolasi, keamanan dan konfigurasi UI aktual. Jangan buka trafik publik atau klaim production-ready tanpa bukti gate pada revisi yang diuji; healthy container bukan bukti penerimaan.

Readiness kanonis `/api/health/ready`; endpoint `/api/health` tetap kompatibel dengan operator lama. Readiness memvalidasi role runtime least-privilege, akses schema/tabel dan storage; `/api/health/live` hanya liveness. Probe memeriksa katalog melalui setiap pool. Uji perilaku RLS tetap diperlukan.

### Isolasi database bisnis (RLS)
Migrasi 0017 mengaktifkan FORCE RLS untuk 17 tabel bisnis. Migrasi 0018 memisahkan akses dan menambahkan RLS untuk tenants, accounts, sessions, subscriptions dan audit_events. Migrasi 0019 mensyaratkan bukti akses ke reservasi privat yang sama saat menyimpan hasil permintaan publik untuk retry.

| Identitas | Akses |
| --- | --- |
| `booking_migrator` | Pemilik schema dan objek, hanya untuk migrasi |
| `booking_control` | Akun, sesi, paket, langganan, outbox dan hitungan dampak suspensi melalui fungsi terbatas |
| `booking_tenant` | Operasi bisnis dalam satu konteks tenant per transaksi, akses staf terbatas |
| `booking_public` | Proyeksi dan fungsi terbatas di `booking_api`, dengan slug atau digest token privat |

Server memeriksa otorisasi sebelum menetapkan konteks lokal transaksi. UUID tenant saja tidak membuka reservasi privat. Fungsi `resolve_private_booking` hanya mengembalikan ID tenant dan reservasi untuk digest yang tepat. RLS membatasi dampak filter yang hilang. Tetap lindungi kredensial runtime dan cegah injeksi SQL.

Ikuti [runbook 0018](../../infra/deploy/MIGRATION-BACKUPS.md#cutover-reservasi-0018) sebelum update. Gate disposable menguji instalasi baru dan replay, kegagalan checksum, rollback migrasi, restore arsip 0017, retensi data, upgrade dan isolasi role. E2E memakai database instalasi baru sehingga akun tes integrasi tidak mengambil alih bootstrap admin.
