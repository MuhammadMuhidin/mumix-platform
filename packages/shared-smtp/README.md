# Pemulihan kata sandi melalui SMTP

Identitas pengirim publik: Mumix Kas, Mumix Resto, Mumix Reservasi, Mumix Kos, Mumix Laundry, Mumix Absen. Kunci routing library tetap `cash`, `order`, `booking`, `kos`, `laundry`, `absen`. Produk baru wajib menggunakan library dan proses sinkronisasi canonical, bukan implementasi SMTP baru.

Resto, Reservasi, dan Kas menjalankan worker di backend masing-masing. Backend memanggil library ini untuk menerbitkan token, mengantrekan email, memproses reset dan melaporkan status. Adaptor produk memeriksa peran, status akun, origin dan CSRF, serta memakai transaksi dan hash kata sandi milik produk. Pengaturan SMTP dan verifikasi operator didokumentasikan di [panduan infrastruktur](../../infra/README.md).

- Token CSPRNG 256 bit disimpan sebagai hash SHA-256. Pengaturan awal berlaku 24 jam. Reset dan konfirmasi perubahan email berlaku 30 menit. Tautan membawa token dalam fragmen URL. Formulir menghapus fragmen dari alamat browser dan mengirim token melalui POST.
- Penerbitan, pembatalan token sebelumnya, dan pengantrean email terjadi dalam satu transaksi. Konsumsi mengunci akun dan memakai token sekali. Konfirmasi email mempertahankan hash kata sandi serta mencabut sesi dan tautan kata sandi lama. Pengaturan dan reset memperbarui hash serta mencabut sesi dalam satu transaksi.
- Payload AES-256-GCM terikat pada produk, akun, alamat email, pekerjaan, tujuan, dan masa berlaku. Worker memeriksa akun sebelum mengirim. Pengaturan dan reset dikirim ke alamat aktif. Konfirmasi dikirim ke alamat tujuan yang disimpan bersama token. Pemberitahuan keamanan ke email lama memakai pekerjaan terenkripsi terpisah. Simpan kunci 32 byte yang berbeda untuk setiap produk.
- Worker memakai PostgreSQL `FOR UPDATE SKIP LOCKED` dengan lease dua menit dan identitas klaim. SMTP berjalan di luar transaksi. Percobaan ulang setelah kegagalan sementara memakai jeda 1, 5, dan 15 menit, maksimal empat percobaan. Setelah lease hilang, worker dapat mengirim ulang pesan yang sama dengan ID pesan dan tautan yang sama. Status **Diterima server email** mencatat penerimaan SMTP. Pengantaran ke inbox bergantung pada server penerima.
- Konsumsi, pencabutan, dan pekerjaan terminal menghapus payload antrean. Worker membersihkan pekerjaan kedaluwarsa dan rate limiter dalam batch maksimum 100 baris per kueri, serta menyimpan riwayat selama 30 hari setelah masa berlaku token. Bila pencabutan bertepatan dengan SMTP yang sudah berjalan, server email masih dapat menerima pesan berisi tautan yang sudah tidak berlaku.
- Permintaan publik memakai jawaban generik dengan jeda seragam, batas 30 permintaan per IP per 15 menit dan empat permintaan per alamat email per jam. Konsumsi dibatasi pada 30 per IP dan sepuluh per akun per 15 menit. Penerbitan ulang berlaku setelah jeda 60 detik untuk token yang masih terbuka.

Build context produk independen. Jalankan `python3 packages/shared-smtp/sync.py` setelah mengubah library, dan `python3 packages/shared-smtp/sync.py --check` untuk memverifikasi salinannya. PNG pada `marks.mjs` memakai ikon header dan warna aksen yang sudah ada di design system. Email menyertakan PNG sebagai CID agar ikon tidak memerlukan request eksternal.

Jalankan `node --test packages/shared-smtp/index.test.mjs` untuk tes fondasi. Tes transaksi PostgreSQL ada di `apps/booking/tests/integration/shared-password-outbox.test.mjs` dan memakai transport injeksi. Jalankan pada fixture Booking disposable melalui gate integrasi produk.

[OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) · [Nodemailer SMTP](https://nodemailer.com/smtp) · [PostgreSQL SELECT](https://www.postgresql.org/docs/current/sql-select.html) · [SMTP RFC 5321](https://www.rfc-editor.org/rfc/rfc5321)

## Notifikasi sistem

Lihat [kontrak notifikasi sistem](NOTIFICATIONS.md) untuk katalog event, outbox terpisah, pengingat, kuota dan pengujian.
