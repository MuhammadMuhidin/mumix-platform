# Mumix Order
Fondasi domain dan database untuk sistem pemesanan QR meja. Belum merupakan aplikasi siap digunakan; belum memiliki UI, API, autentikasi runtime, deployment VPS, atau storage. Jangan mengaktifkan routing domain/deployment sebelum gate produk lengkap.
Kontrak bisnis: [docs/business-process.md](docs/business-process.md). Aturan engineering: [AGENTS.md](AGENTS.md).
Kode saat ini: validasi slug, kalkulasi harga dan biaya rupiah, jadwal lintas tengah malam, perpanjangan langganan, skema tenant/RLS, nomor harian atomik, snapshot menu, penguncian dan konfirmasi pembayaran atomik dengan idempotency, expiry/cancel dan rekonsiliasi lock tanpa dana.
## Verifikasi fondasi
Node.js 24 (native TypeScript, tanpa instalasi dependency untuk unit test), Docker untuk integrasi PostgreSQL 17:
```sh
node --test tests/unit/*.test.ts
bash tests/integration/run.sh
```
Skrip hanya menjalankan container PostgreSQL sementara bernama acak tanpa port publik. Tidak menyentuh data produk lain. CI memiliki gate Order tersendiri. Hasil gate harus diperiksa pada revisi PR.
## Batas implementasi
Belum ada Prisma schema/client, login/CSRF/session, resolver QR, rate limit, CRUD, API, dashboard, upload foto, struk, laporan, atau deployment; role database yang ada hanya fondasi untuk runtime yang belum dibangun. Jangan memberikan akses langsung database ke pengguna. Server nanti wajib mengikat tenant dan aktor ke sesi tepercaya, menolak mutasi tenant expired, memvalidasi seluruh varian/tambahan dan harga, serta menjalankan pembuatan/pengubahan order atomik. Uji konkurensi multi-koneksi dan E2E belum ada. Belum ada perintah root PRODUCT=order.
Checkout membedakan reservasi lock (2 menit) dengan penanda sebelum menerima uang. Lock tanpa penerimaan dapat lepas; jika penerimaan sudah dimulai, expiry tidak otomatis menyerahkan order kepada kasir lain. Kasir asli hanya mencatat pembayaran yang sudah diterima, atau pemilik merekonsiliasi bahwa dana belum diterima. Detail kasus melewati expiry/langganan dan alur UI rekonsiliasi perlu review sebelum produksi. Durasi paket saat ini satuan hari; dasar pajak dapat subtotal atau subtotal+layanan, pembulatan setengah ke atas.
