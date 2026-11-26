# MUMIX CASH

Aplikasi kas bersama untuk bendahara. Phase 1 mencakup akun, langganan manual, identitas kas dan publikasi identitas melalui `/member/[slug]`. Spesifikasi produk dan batas peran ada di [AGENTS.md](AGENTS.md). Hasil verifikasi dan batas rilis tercantum dalam [laporan Phase 1](docs/phase-1-report.md).

## Menjalankan dari checkout baru

Gunakan Linux atau macOS, Node.js 24, npm, Make, Docker dan Docker Compose v2. Jalankan dari root repository.

```sh
npm ci
make migrate
make dev
```

Buka http://localhost:3000. Pertahankan hostname `localhost` sepanjang sesi. Browser memperlakukan loopback sebagai secure context untuk cookie Secure. Setiap origin di luar loopback memerlukan HTTPS. `make migrate` membuat konfigurasi development acak di `.local/stack.env` (0600), menjalankan PostgreSQL dan MinIO, menyiapkan policy bucket, lalu menerapkan migration versioned. Jangan menghapus atau meregenerasi berkas ini selama volume masih digunakan. Tidak ada akun atau paket bawaan.

### Bootstrap dan pemulihan admin

Gunakan terminal privat di host operator. Perintah berikut memakai Bash, meminta kata sandi minimal 15 karakter melalui input tersembunyi dan mengirimnya melalui stdin. Email dibaca saat runtime.

```bash
read -r -p 'Email admin: ' admin_email
read -rs -p 'Kata sandi: ' admin_password; printf '\n'
printf '%s' "$admin_password" | sh infra/local.sh operator npm run admin -- bootstrap "$admin_email"
unset admin_password
```

Bootstrap dikunci di database dan menolak admin kedua. Untuk memulihkan kredensial admin, jalankan `sh infra/local.sh operator npm run admin -- reset "$admin_email"` di terminal privat. Reset mencabut semua sesi dan menghasilkan kode sekali pakai yang berakhir dalam 30 menit. Hindari merekam keluaran terminal atau meneruskan kode ke log.

### Alur pertama

1. Masuk di `/login`. Di `/admin`, buat paket dengan durasi dan harga yang ditetapkan operator.
2. Buat pelanggan. Aplikasi membuat akun dan satu tenant dalam transaksi yang sama. Kirim kode sekali pakai melalui kanal privat yang telah diverifikasi.
3. Buka rincian pelanggan, pilih paket dan aktifkan setelah pembayaran langganan diverifikasi.
4. Pelanggan menetapkan kata sandi di bagian **Aktivasi atau reset** pada `/login`. Di `/dashboard`, simpan nama dan slug, periksa pratinjau, lalu konfirmasi publikasi.
5. Uji `/member/[slug]` dari sesi anonim. Arsip, suspensi, pencabutan, atau akhir masa aktif segera menutup portal. Ekspor privat Phase 1 memuat metadata identitas kas dalam JSON.

## Konfigurasi dan batas kepercayaan

| Proses | Konfigurasi |
| --- | --- |
| Aplikasi | `APP_ORIGIN`, tiga URL koneksi runtime pada [.env.example](.env.example), `RATE_KEY` acak 32 byte hex, endpoint/bucket/kredensial storage terbatas |
| Operator | `MIGRATION_DATABASE_URL` khusus `cash_migrator` untuk migrasi dan bootstrap/reset |
| PostgreSQL baru | `infra/init-db.sh` membuat role, menetapkan pemilik schema, mencabut CREATE/TEMP publik dan memisahkan privilege |
| MinIO | `infra/storage-init.sh` membuat bucket privat dan identitas khusus PutObject pada prefix karantina |
| Opsional | `WHATSAPP_NUMBER` dalam format internasional tanpa tanda tambah. `TRUST_PROXY_IP=yes` hanya di belakang ingress tunggal yang **menimpa** X-Real-IP dan mencegah akses langsung ke app |

Generator development menghasilkan password hex yang aman di URL. Untuk secret eksternal, percent-encode komponen password di connection string. Jalankan proses aplikasi hanya dengan env runtime. Compose memberikan password migrator hanya ke inisialisasi DB. Aplikasi yang dijalankan lewat `make dev` membaca env runtime melalui wrapper. Jangan source seluruh env operator ke shell yang menjalankan Next.

`docker-compose.yml` memakai project `cash`, named volumes dan network privat. Frontend modular monolith mendengarkan port 3000. File override development mengekspos PostgreSQL (55432) dan MinIO (59000) hanya ke loopback untuk CLI/test lokal. Untuk produksi, siapkan ingress TLS ke frontend dan isolasi database/storage sesuai [arsitektur](docs/architecture.md). Image frontend menjalankan Node sebagai pengguna non-root. Konfigurasi ini tidak memasang reverse proxy atau melakukan deployment. Untuk menghentikan stack lokal dan menyimpan volume, gunakan `docker compose --env-file .local/stack.env -f docker-compose.yml -f docker-compose.dev.yml stop`.

## Verifikasi

Gunakan database dan bucket lokal khusus uji. Suite membuat beberapa akun sintetis, paket dan objek karantina. Seluruh data uji menggunakan domain `example.invalid` dan kredensial acak.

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

`npm run start` melayani bundle standalone sesudah build (gunakan `sh infra/local.sh runtime npm run start` untuk konfigurasi lokal). `GET /api/health/live` memeriksa proses. `GET /api/health/ready` mengembalikan 200/503 dari pemeriksaan koneksi database runtime dan MinIO. Pipeline PR menjalankan gate otomatis dan pemindaian image.

## Struktur dan perubahan data

- `src/app` berisi halaman, formulir dan HTTP handler. `src/modules` menangani auth, customer-admin, subscription, tenant, transparency dan audit. `src/shared` menangani validasi environment, akses Prisma, transport HTTP dan storage.
- Model relasional berada di [prisma/schema.prisma](prisma/schema.prisma). SQL otoritatif untuk RLS, trigger dan GRANT ada di [prisma/migrations](prisma/migrations).
- Terapkan migrasi melalui `npm run db:migrate` dengan kredensial operator. Verifikasi migrasi tertunda dan backup terenkripsi DB beserta private objects sebelum perubahan environment berisi data. Jika rilis aplikasi gagal, gunakan image sebelumnya hanya jika kompatibel. Pertahankan data serta histori audit dan lakukan perbaikan schema melalui migrasi maju yang direview. Restore terisolasi dan target RPO/RTO merupakan gate produksi.

## Spesifikasi

[Proses bisnis](docs/business-process.md) · [Arsitektur](docs/architecture.md) · [Keamanan](docs/security.md) · [Desain data](docs/database-design.md) · [Referensi migrasi](docs/migration-reference.md) · [UI/UX](docs/ui-ux.md) · [Testing](docs/testing.md) · [Acceptance criteria](docs/acceptance-criteria.md)
