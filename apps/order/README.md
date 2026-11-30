# Mumix Order
Aplikasi QR meja dalam pengembangan. Stack development Next.js/TypeScript, Prisma dan PostgreSQL dengan pin yang mengikuti Cash. Belum tersedia deployment produksi; jangan mengarahkan domain publik.
Kontrak bisnis: [docs/business-process.md](docs/business-process.md). Aturan engineering: [AGENTS.md](AGENTS.md).
## Kode yang tersedia
- Skema tenant/RLS, relasi tenant, slug permanen, nomor harian atomik, snapshot transaksi, perhitungan rupiah, jadwal operasional, perpanjangan masa aktif.
- Lock checkout, marker sebelum menerima uang, konfirmasi idempotent, pembatalan/expiry dan rekonsiliasi lock tanpa dana di database.
- Login, sesi opaque yang disimpan sebagai hash, Argon2id, rate limit, origin guard, ganti kata sandi pertama, logout, role guard dan tampilan informasi akun.
- Admin: membuat dan mengubah paket, aktivasi outlet+owner+langganan atomik setelah pembayaran, perpanjangan dan histori langganan. Paket tidak memiliki harga/deskripsi bawaan. Belum ada reset/suspend UI.
- Container development terpisah dengan role migrator/control/tenant, healthcheck dan provisioning.
## Menjalankan development
Node.js 24, Docker Compose v2, Make, Python 3. Dari `apps/order`:
```sh
make config
make dev
```
Port default loopback 3140, buka http://localhost:3140. Konfigurasi `.local/stack.env` (0600) dibuat acak dan tidak ditimpa. Jangan mengganti credential saat volume masih dipakai.
Bootstrap admin pertama (Bash, input tersembunyi):
```sh
read -r -p 'Username admin: ' admin_username
read -rs -p 'Kata sandi admin (minimal 15 karakter): ' admin_password; printf '\n'
printf '%s' "$admin_password" | bash infra/local.sh --profile provision run --rm -T migrate node scripts/admin.mjs "$admin_username"
unset admin_password
```
`make status`, `make logs`, `make stop` khusus project order-dev; stop tidak menghapus volume.
## Verifikasi
```sh
npm ci
make test
```
Unit, integrasi PostgreSQL disposable, tes role, checkout dan konkurensi dua koneksi; CI juga mencoba build, smoke HTTP dan scan source/dependency/image. Bukti kelulusan harus diperiksa pada revisi aktual.
## Batas implementasi
Belum tersedia pengelolaan katalog/meja/kasir oleh pemilik, QR publik, keranjang, pembuatan/pengubahan order lewat UI/API, notifikasi kasir, struk/tiket, laporan Excel, foto/storage, konfigurasi jadwal operasional UI, full E2E, backup/restore atau operasi produksi root `PRODUCT=order`. Jangan akses DB langsung dari pengguna. Server nanti wajib mengikat tenant dan aktor ke sesi tepercaya, menolak mutasi tenant expired, memvalidasi seluruh varian/tambahan dan harga, serta menjalankan pembuatan/pengubahan order atomik.
Checkout membedakan lock (2 menit) dengan marker sebelum menerima uang. Jika penerimaan sudah dimulai, expiry tidak otomatis menyerahkan order ke kasir lain. Kasir asli hanya mencatat pembayaran yang telah diterima, atau pemilik merekonsiliasi bahwa dana belum diterima. Kasus melewati expiry/langganan, metode yang dinonaktifkan saat pembayaran, serta alur UI rekonsiliasi perlu review. Durasi paket hari; dasar pajak selectable, pembulatan setengah ke atas. Belum ada MinIO karena upload belum dibangun; tidak ada service kosong.
